package models

import "time"

type EventType string

const (
	EventAdded    EventType = "ADDED"
	EventModified EventType = "MODIFIED"
	EventDeleted  EventType = "DELETED"
)

type ResourceKind string

const (
	KindPod           ResourceKind = "Pod"
	KindNode          ResourceKind = "Node"
	KindDeployment    ResourceKind = "Deployment"
	KindStatefulSet   ResourceKind = "StatefulSet"
	KindService       ResourceKind = "Service"
	KindEvent         ResourceKind = "Event"
)

// GameEvent is what we send over the WebSocket
type GameEvent struct {
	Type      EventType    `json:"type"`
	Kind      ResourceKind `json:"kind"`
	Resource  any          `json:"resource"`
	Timestamp time.Time    `json:"timestamp"`
}

// PodState represents a pod as a "unit"
type PodState struct {
	UID       string            `json:"uid"`
	Name      string            `json:"name"`
	Namespace string            `json:"namespace"`
	NodeName  string            `json:"nodeName"`
	Phase     string            `json:"phase"`
	Ready     bool              `json:"ready"`
	Labels    map[string]string `json:"labels"`
	CPUUsage  int64             `json:"cpuUsage"`  // millicores
	MemUsage  int64             `json:"memUsage"`  // bytes
	CreatedAt time.Time         `json:"createdAt"`
}

// NodeState represents a node as a "base"
type NodeState struct {
	UID            string    `json:"uid"`
	Name           string    `json:"name"`
	Ready          bool      `json:"ready"`
	CPUCapacity    int64     `json:"cpuCapacity"`    // millicores
	MemCapacity    int64     `json:"memCapacity"`    // bytes
	CPUAllocatable int64     `json:"cpuAllocatable"` // millicores
	MemAllocatable int64     `json:"memAllocatable"` // bytes
	PodCount       int       `json:"podCount"`
	CreatedAt      time.Time `json:"createdAt"`
}

// DeploymentState represents a deployment as a "production building"
type DeploymentState struct {
	UID               string    `json:"uid"`
	Name              string    `json:"name"`
	Namespace         string    `json:"namespace"`
	Replicas          int32     `json:"replicas"`
	ReadyReplicas     int32     `json:"readyReplicas"`
	AvailableReplicas int32     `json:"availableReplicas"`
	CreatedAt         time.Time `json:"createdAt"`
}

// StatefulSetState represents a statefulset as a "storage building"
type StatefulSetState struct {
	UID               string    `json:"uid"`
	Name              string    `json:"name"`
	Namespace         string    `json:"namespace"`
	Replicas          int32     `json:"replicas"`
	ReadyReplicas     int32     `json:"readyReplicas"`
	CurrentReplicas   int32     `json:"currentReplicas"`
	CreatedAt         time.Time `json:"createdAt"`
}

// ServiceState represents a service as a "relay tower" or connection point
type ServiceState struct {
	UID        string            `json:"uid"`
	Name       string            `json:"name"`
	Namespace  string            `json:"namespace"`
	Type       string            `json:"type"` // ClusterIP, NodePort, LoadBalancer
	ClusterIP  string            `json:"clusterIP"`
	ExternalIP string            `json:"externalIP,omitempty"`
	Ports      []ServicePort     `json:"ports"`
	Selector   map[string]string `json:"selector"`
	CreatedAt  time.Time         `json:"createdAt"`
}

// ServicePort represents a port exposed by a service
type ServicePort struct {
	Name       string `json:"name"`
	Port       int32  `json:"port"`
	TargetPort int32  `json:"targetPort"`
	NodePort   int32  `json:"nodePort,omitempty"`
	Protocol   string `json:"protocol"`
}

// EventState represents a K8s event for the timeline
type EventState struct {
	UID            string    `json:"uid"`
	Type           string    `json:"type"` // Normal, Warning
	Reason         string    `json:"reason"`
	Message        string    `json:"message"`
	InvolvedKind   string    `json:"involvedKind"`
	InvolvedName   string    `json:"involvedName"`
	InvolvedNS     string    `json:"involvedNamespace"`
	Count          int32     `json:"count"`
	FirstTimestamp time.Time `json:"firstTimestamp"`
	LastTimestamp  time.Time `json:"lastTimestamp"`
}

// ClusterStats for the top resource bar
type ClusterStats struct {
	TotalCPU     int64 `json:"totalCpu"`
	UsedCPU      int64 `json:"usedCpu"`
	TotalMem     int64 `json:"totalMem"`
	UsedMem      int64 `json:"usedMem"`
	TotalPods    int   `json:"totalPods"`
	RunningPods  int   `json:"runningPods"`
	TotalNodes   int   `json:"totalNodes"`
	ReadyNodes   int   `json:"readyNodes"`
}

// Alert for "under attack" style notifications
type Alert struct {
	ID        string       `json:"id"`
	Severity  string       `json:"severity"` // critical, warning, info
	Kind      ResourceKind `json:"kind"`
	Name      string       `json:"name"`
	Namespace string       `json:"namespace"`
	Message   string       `json:"message"`
	Timestamp time.Time    `json:"timestamp"`
}
