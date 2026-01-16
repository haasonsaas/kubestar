package state

import (
	"sync"

	"github.com/jonathan/kubestar/internal/models"
)

// Store maintains the current state of all K8s resources
type Store struct {
	pods        map[string]models.PodState
	nodes       map[string]models.NodeState
	deployments map[string]models.DeploymentState
	mu          sync.RWMutex
}

func NewStore() *Store {
	return &Store{
		pods:        make(map[string]models.PodState),
		nodes:       make(map[string]models.NodeState),
		deployments: make(map[string]models.DeploymentState),
	}
}

// UpdateFromEvent updates the store based on a game event
func (s *Store) UpdateFromEvent(event models.GameEvent) {
	s.mu.Lock()
	defer s.mu.Unlock()

	switch event.Kind {
	case models.KindPod:
		pod := event.Resource.(models.PodState)
		if event.Type == models.EventDeleted {
			delete(s.pods, pod.UID)
		} else {
			s.pods[pod.UID] = pod
		}
	case models.KindNode:
		node := event.Resource.(models.NodeState)
		if event.Type == models.EventDeleted {
			delete(s.nodes, node.UID)
		} else {
			s.nodes[node.UID] = node
		}
	case models.KindDeployment:
		deploy := event.Resource.(models.DeploymentState)
		if event.Type == models.EventDeleted {
			delete(s.deployments, deploy.UID)
		} else {
			s.deployments[deploy.UID] = deploy
		}
	}
}

// GetSnapshot returns all current resources as ADDED events
func (s *Store) GetSnapshot() []models.GameEvent {
	s.mu.RLock()
	defer s.mu.RUnlock()

	events := make([]models.GameEvent, 0, len(s.pods)+len(s.nodes)+len(s.deployments))

	for _, node := range s.nodes {
		events = append(events, models.GameEvent{
			Type:     models.EventAdded,
			Kind:     models.KindNode,
			Resource: node,
		})
	}

	for _, deploy := range s.deployments {
		events = append(events, models.GameEvent{
			Type:     models.EventAdded,
			Kind:     models.KindDeployment,
			Resource: deploy,
		})
	}

	for _, pod := range s.pods {
		events = append(events, models.GameEvent{
			Type:     models.EventAdded,
			Kind:     models.KindPod,
			Resource: pod,
		})
	}

	return events
}
