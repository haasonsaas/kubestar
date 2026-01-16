package k8s

import (
	"context"
	"log"
	"sync"
	"time"

	"github.com/jonathan/kubestar/internal/models"
	appsv1 "k8s.io/api/apps/v1"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/watch"
)

type Watcher struct {
	client  *Client
	events  chan models.GameEvent
	alerts  chan models.Alert
	stopCh  chan struct{}
	metrics map[string]PodMetrics // key: namespace/name
	mu      sync.RWMutex
}

func NewWatcher(client *Client) *Watcher {
	return &Watcher{
		client:  client,
		events:  make(chan models.GameEvent, 1000),
		alerts:  make(chan models.Alert, 100),
		stopCh:  make(chan struct{}),
		metrics: make(map[string]PodMetrics),
	}
}

func (w *Watcher) Events() <-chan models.GameEvent {
	return w.events
}

func (w *Watcher) Alerts() <-chan models.Alert {
	return w.alerts
}

func (w *Watcher) Start(ctx context.Context) error {
	go w.watchPods(ctx)
	go w.watchNodes(ctx)
	go w.watchDeployments(ctx)
	go w.watchStatefulSets(ctx)
	go w.watchServices(ctx)
	go w.watchEvents(ctx)
	go w.pollMetrics(ctx)
	return nil
}

// pollMetrics periodically fetches pod metrics and broadcasts updates
func (w *Watcher) pollMetrics(ctx context.Context) {
	ticker := time.NewTicker(5 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-w.stopCh:
			return
		case <-ticker.C:
			metrics, err := w.client.GetAllPodMetrics(ctx)
			if err != nil {
				// Metrics server may not be available, that's ok
				continue
			}

			w.mu.Lock()
			w.metrics = metrics
			w.mu.Unlock()

			// Emit metric updates for all pods
			w.broadcastMetricUpdates(ctx)
		}
	}
}

// broadcastMetricUpdates sends MODIFIED events for pods with updated metrics
func (w *Watcher) broadcastMetricUpdates(ctx context.Context) {
	// Get current pods from k8s
	podList, err := w.client.Clientset().CoreV1().Pods("").List(ctx, metav1.ListOptions{})
	if err != nil {
		return
	}

	for _, pod := range podList.Items {
		podState := w.podToState(&pod)
		if podState.CPUUsage > 0 || podState.MemUsage > 0 {
			gameEvent := models.GameEvent{
				Type:      models.EventModified,
				Kind:      models.KindPod,
				Resource:  podState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
			}
		}
	}
}

func (w *Watcher) Stop() {
	close(w.stopCh)
}

func (w *Watcher) watchPods(ctx context.Context) {
	for {
		// First, list all existing pods
		podList, err := w.client.Clientset().CoreV1().Pods("").List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing pods: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing pods", len(podList.Items))

		// Emit existing pods as ADDED events
		for _, pod := range podList.Items {
			podState := w.podToState(&pod)
			gameEvent := models.GameEvent{
				Type:      models.EventAdded,
				Kind:      models.KindPod,
				Resource:  podState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
				log.Println("Event channel full, dropping pod event")
			}
		}

		// Now watch for changes starting from the resourceVersion
		watcher, err := w.client.Clientset().CoreV1().Pods("").Watch(ctx, metav1.ListOptions{
			ResourceVersion: podList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching pods: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handlePodEvents(watcher)
	}
}

func (w *Watcher) handlePodEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		pod, ok := event.Object.(*corev1.Pod)
		if !ok {
			continue
		}

		podState := w.podToState(pod)
		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindPod,
			Resource:  podState,
			Timestamp: time.Now(),
		}

		log.Printf("Pod event: %s %s/%s", event.Type, pod.Namespace, pod.Name)

		select {
		case w.events <- gameEvent:
		default:
			log.Println("Event channel full, dropping pod event")
		}

		// Check for alerts
		w.checkPodAlerts(pod, event.Type)
	}
}

func (w *Watcher) podToState(pod *corev1.Pod) models.PodState {
	ready := false
	for _, cond := range pod.Status.Conditions {
		if cond.Type == corev1.PodReady && cond.Status == corev1.ConditionTrue {
			ready = true
			break
		}
	}

	// Get metrics if available
	var cpuUsage, memUsage int64
	w.mu.RLock()
	if m, ok := w.metrics[pod.Namespace+"/"+pod.Name]; ok {
		cpuUsage = m.CPU
		memUsage = m.Memory
	}
	w.mu.RUnlock()

	return models.PodState{
		UID:       string(pod.UID),
		Name:      pod.Name,
		Namespace: pod.Namespace,
		NodeName:  pod.Spec.NodeName,
		Phase:     string(pod.Status.Phase),
		Ready:     ready,
		Labels:    pod.Labels,
		CPUUsage:  cpuUsage,
		MemUsage:  memUsage,
		CreatedAt: pod.CreationTimestamp.Time,
	}
}

func (w *Watcher) checkPodAlerts(pod *corev1.Pod, eventType watch.EventType) {
	// CrashLoopBackOff detection
	for _, cs := range pod.Status.ContainerStatuses {
		if cs.State.Waiting != nil && cs.State.Waiting.Reason == "CrashLoopBackOff" {
			alert := models.Alert{
				ID:        string(pod.UID) + "-crashloop",
				Severity:  "critical",
				Kind:      models.KindPod,
				Name:      pod.Name,
				Namespace: pod.Namespace,
				Message:   "Pod is in CrashLoopBackOff",
				Timestamp: time.Now(),
			}
			select {
			case w.alerts <- alert:
			default:
			}
		}

		// OOMKilled detection
		if cs.LastTerminationState.Terminated != nil &&
			cs.LastTerminationState.Terminated.Reason == "OOMKilled" {
			alert := models.Alert{
				ID:        string(pod.UID) + "-oom",
				Severity:  "critical",
				Kind:      models.KindPod,
				Name:      pod.Name,
				Namespace: pod.Namespace,
				Message:   "Pod was OOMKilled",
				Timestamp: time.Now(),
			}
			select {
			case w.alerts <- alert:
			default:
			}
		}
	}
}

func (w *Watcher) watchNodes(ctx context.Context) {
	for {
		// First, list all existing nodes
		nodeList, err := w.client.Clientset().CoreV1().Nodes().List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing nodes: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing nodes", len(nodeList.Items))

		// Emit existing nodes as ADDED events
		for _, node := range nodeList.Items {
			nodeState := w.nodeToState(&node)
			gameEvent := models.GameEvent{
				Type:      models.EventAdded,
				Kind:      models.KindNode,
				Resource:  nodeState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
				log.Println("Event channel full, dropping node event")
			}
		}

		// Now watch for changes
		watcher, err := w.client.Clientset().CoreV1().Nodes().Watch(ctx, metav1.ListOptions{
			ResourceVersion: nodeList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching nodes: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handleNodeEvents(watcher)
	}
}

func (w *Watcher) handleNodeEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		node, ok := event.Object.(*corev1.Node)
		if !ok {
			continue
		}

		nodeState := w.nodeToState(node)
		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindNode,
			Resource:  nodeState,
			Timestamp: time.Now(),
		}

		log.Printf("Node event: %s %s", event.Type, node.Name)

		select {
		case w.events <- gameEvent:
		default:
			log.Println("Event channel full, dropping node event")
		}
	}
}

func (w *Watcher) nodeToState(node *corev1.Node) models.NodeState {
	ready := false
	for _, cond := range node.Status.Conditions {
		if cond.Type == corev1.NodeReady && cond.Status == corev1.ConditionTrue {
			ready = true
			break
		}
	}

	cpuCap := node.Status.Capacity.Cpu().MilliValue()
	memCap := node.Status.Capacity.Memory().Value()
	cpuAlloc := node.Status.Allocatable.Cpu().MilliValue()
	memAlloc := node.Status.Allocatable.Memory().Value()

	return models.NodeState{
		UID:            string(node.UID),
		Name:           node.Name,
		Ready:          ready,
		CPUCapacity:    cpuCap,
		MemCapacity:    memCap,
		CPUAllocatable: cpuAlloc,
		MemAllocatable: memAlloc,
		CreatedAt:      node.CreationTimestamp.Time,
	}
}

func (w *Watcher) watchDeployments(ctx context.Context) {
	for {
		// First, list all existing deployments
		deployList, err := w.client.Clientset().AppsV1().Deployments("").List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing deployments: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing deployments", len(deployList.Items))

		// Emit existing deployments as ADDED events
		for _, deploy := range deployList.Items {
			deployState := models.DeploymentState{
				UID:               string(deploy.UID),
				Name:              deploy.Name,
				Namespace:         deploy.Namespace,
				Replicas:          *deploy.Spec.Replicas,
				ReadyReplicas:     deploy.Status.ReadyReplicas,
				AvailableReplicas: deploy.Status.AvailableReplicas,
				CreatedAt:         deploy.CreationTimestamp.Time,
			}
			gameEvent := models.GameEvent{
				Type:      models.EventAdded,
				Kind:      models.KindDeployment,
				Resource:  deployState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
				log.Println("Event channel full, dropping deployment event")
			}
		}

		// Now watch for changes
		watcher, err := w.client.Clientset().AppsV1().Deployments("").Watch(ctx, metav1.ListOptions{
			ResourceVersion: deployList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching deployments: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handleDeploymentEvents(watcher)
	}
}

func (w *Watcher) handleDeploymentEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		deploy, ok := event.Object.(*appsv1.Deployment)
		if !ok {
			continue
		}

		deployState := models.DeploymentState{
			UID:               string(deploy.UID),
			Name:              deploy.Name,
			Namespace:         deploy.Namespace,
			Replicas:          *deploy.Spec.Replicas,
			ReadyReplicas:     deploy.Status.ReadyReplicas,
			AvailableReplicas: deploy.Status.AvailableReplicas,
			CreatedAt:         deploy.CreationTimestamp.Time,
		}

		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindDeployment,
			Resource:  deployState,
			Timestamp: time.Now(),
		}

		log.Printf("Deployment event: %s %s/%s", event.Type, deploy.Namespace, deploy.Name)

		select {
		case w.events <- gameEvent:
		default:
			log.Println("Event channel full, dropping deployment event")
		}
	}
}

func (w *Watcher) watchStatefulSets(ctx context.Context) {
	for {
		// First, list all existing statefulsets
		ssList, err := w.client.Clientset().AppsV1().StatefulSets("").List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing statefulsets: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing statefulsets", len(ssList.Items))

		// Emit existing statefulsets as ADDED events
		for _, ss := range ssList.Items {
			ssState := w.statefulSetToState(&ss)
			gameEvent := models.GameEvent{
				Type:      models.EventAdded,
				Kind:      models.KindStatefulSet,
				Resource:  ssState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
				log.Println("Event channel full, dropping statefulset event")
			}
		}

		// Now watch for changes
		watcher, err := w.client.Clientset().AppsV1().StatefulSets("").Watch(ctx, metav1.ListOptions{
			ResourceVersion: ssList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching statefulsets: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handleStatefulSetEvents(watcher)
	}
}

func (w *Watcher) handleStatefulSetEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		ss, ok := event.Object.(*appsv1.StatefulSet)
		if !ok {
			continue
		}

		ssState := w.statefulSetToState(ss)
		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindStatefulSet,
			Resource:  ssState,
			Timestamp: time.Now(),
		}

		log.Printf("StatefulSet event: %s %s/%s", event.Type, ss.Namespace, ss.Name)

		select {
		case w.events <- gameEvent:
		default:
			log.Println("Event channel full, dropping statefulset event")
		}
	}
}

func (w *Watcher) statefulSetToState(ss *appsv1.StatefulSet) models.StatefulSetState {
	return models.StatefulSetState{
		UID:             string(ss.UID),
		Name:            ss.Name,
		Namespace:       ss.Namespace,
		Replicas:        *ss.Spec.Replicas,
		ReadyReplicas:   ss.Status.ReadyReplicas,
		CurrentReplicas: ss.Status.CurrentReplicas,
		CreatedAt:       ss.CreationTimestamp.Time,
	}
}

func (w *Watcher) watchServices(ctx context.Context) {
	for {
		// First, list all existing services
		svcList, err := w.client.Clientset().CoreV1().Services("").List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing services: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing services", len(svcList.Items))

		// Emit existing services as ADDED events
		for _, svc := range svcList.Items {
			svcState := w.serviceToState(&svc)
			gameEvent := models.GameEvent{
				Type:      models.EventAdded,
				Kind:      models.KindService,
				Resource:  svcState,
				Timestamp: time.Now(),
			}
			select {
			case w.events <- gameEvent:
			default:
				log.Println("Event channel full, dropping service event")
			}
		}

		// Now watch for changes
		watcher, err := w.client.Clientset().CoreV1().Services("").Watch(ctx, metav1.ListOptions{
			ResourceVersion: svcList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching services: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handleServiceEvents(watcher)
	}
}

func (w *Watcher) handleServiceEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		svc, ok := event.Object.(*corev1.Service)
		if !ok {
			continue
		}

		svcState := w.serviceToState(svc)
		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindService,
			Resource:  svcState,
			Timestamp: time.Now(),
		}

		log.Printf("Service event: %s %s/%s", event.Type, svc.Namespace, svc.Name)

		select {
		case w.events <- gameEvent:
		default:
			log.Println("Event channel full, dropping service event")
		}
	}
}

func (w *Watcher) serviceToState(svc *corev1.Service) models.ServiceState {
	ports := make([]models.ServicePort, 0, len(svc.Spec.Ports))
	for _, p := range svc.Spec.Ports {
		ports = append(ports, models.ServicePort{
			Name:       p.Name,
			Port:       p.Port,
			TargetPort: p.TargetPort.IntVal,
			NodePort:   p.NodePort,
			Protocol:   string(p.Protocol),
		})
	}

	externalIP := ""
	if len(svc.Status.LoadBalancer.Ingress) > 0 {
		if svc.Status.LoadBalancer.Ingress[0].IP != "" {
			externalIP = svc.Status.LoadBalancer.Ingress[0].IP
		} else {
			externalIP = svc.Status.LoadBalancer.Ingress[0].Hostname
		}
	}

	return models.ServiceState{
		UID:        string(svc.UID),
		Name:       svc.Name,
		Namespace:  svc.Namespace,
		Type:       string(svc.Spec.Type),
		ClusterIP:  svc.Spec.ClusterIP,
		ExternalIP: externalIP,
		Ports:      ports,
		Selector:   svc.Spec.Selector,
		CreatedAt:  svc.CreationTimestamp.Time,
	}
}

func (w *Watcher) watchEvents(ctx context.Context) {
	for {
		// List recent events (last hour)
		eventList, err := w.client.Clientset().CoreV1().Events("").List(ctx, metav1.ListOptions{})
		if err != nil {
			log.Printf("Error listing events: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		log.Printf("Found %d existing events", len(eventList.Items))

		// Only emit recent events (last 5 minutes) to avoid flooding
		cutoff := time.Now().Add(-5 * time.Minute)
		for _, evt := range eventList.Items {
			if evt.LastTimestamp.Time.After(cutoff) {
				evtState := w.eventToState(&evt)
				gameEvent := models.GameEvent{
					Type:      models.EventAdded,
					Kind:      models.KindEvent,
					Resource:  evtState,
					Timestamp: time.Now(),
				}
				select {
				case w.events <- gameEvent:
				default:
				}
			}
		}

		// Now watch for new events
		watcher, err := w.client.Clientset().CoreV1().Events("").Watch(ctx, metav1.ListOptions{
			ResourceVersion: eventList.ResourceVersion,
		})
		if err != nil {
			log.Printf("Error watching events: %v", err)
			time.Sleep(5 * time.Second)
			continue
		}

		w.handleEventEvents(watcher)
	}
}

func (w *Watcher) handleEventEvents(watcher watch.Interface) {
	defer watcher.Stop()

	for event := range watcher.ResultChan() {
		evt, ok := event.Object.(*corev1.Event)
		if !ok {
			continue
		}

		evtState := w.eventToState(evt)
		gameEvent := models.GameEvent{
			Type:      models.EventType(event.Type),
			Kind:      models.KindEvent,
			Resource:  evtState,
			Timestamp: time.Now(),
		}

		// Convert Warning events to alerts
		if evt.Type == "Warning" {
			alert := models.Alert{
				ID:        string(evt.UID),
				Severity:  "warning",
				Kind:      models.ResourceKind(evt.InvolvedObject.Kind),
				Name:      evt.InvolvedObject.Name,
				Namespace: evt.InvolvedObject.Namespace,
				Message:   evt.Message,
				Timestamp: evt.LastTimestamp.Time,
			}
			select {
			case w.alerts <- alert:
			default:
			}
		}

		select {
		case w.events <- gameEvent:
		default:
		}
	}
}

func (w *Watcher) eventToState(evt *corev1.Event) models.EventState {
	return models.EventState{
		UID:            string(evt.UID),
		Type:           evt.Type,
		Reason:         evt.Reason,
		Message:        evt.Message,
		InvolvedKind:   evt.InvolvedObject.Kind,
		InvolvedName:   evt.InvolvedObject.Name,
		InvolvedNS:     evt.InvolvedObject.Namespace,
		Count:          evt.Count,
		FirstTimestamp: evt.FirstTimestamp.Time,
		LastTimestamp:  evt.LastTimestamp.Time,
	}
}
