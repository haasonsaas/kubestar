package ws

import (
	"log"
	"sync"

	"github.com/jonathan/kubestar/internal/k8s"
	"github.com/jonathan/kubestar/internal/models"
	"github.com/jonathan/kubestar/internal/state"
)

// Hub maintains the set of active clients and broadcasts messages
type Hub struct {
	clients    map[*Client]bool
	broadcast  chan []byte
	register   chan *Client
	unregister chan *Client
	mu         sync.RWMutex
	store      *state.Store
	k8sClient  *k8s.Client
}

func NewHub(store *state.Store, k8sClient *k8s.Client) *Hub {
	return &Hub{
		clients:    make(map[*Client]bool),
		broadcast:  make(chan []byte, 256),
		register:   make(chan *Client),
		unregister: make(chan *Client),
		store:      store,
		k8sClient:  k8sClient,
	}
}

func (h *Hub) K8sClient() *k8s.Client {
	return h.k8sClient
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()
			log.Printf("Client connected. Total clients: %d", len(h.clients))

			// Send initial state to new client
			go h.sendInitialState(client)

		case client := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				close(client.send)
			}
			h.mu.Unlock()
			log.Printf("Client disconnected. Total clients: %d", len(h.clients))

		case message := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- message:
				default:
					close(client.send)
					delete(h.clients, client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) BroadcastEvent(event models.GameEvent) {
	// JSON encoding happens in the client's write pump
	// For now, we'll encode here for simplicity
	data, err := encodeEvent(event)
	if err != nil {
		log.Printf("Error encoding event: %v", err)
		return
	}

	select {
	case h.broadcast <- data:
	default:
		log.Println("Broadcast channel full")
	}
}

func (h *Hub) BroadcastAlert(alert models.Alert) {
	data, err := encodeAlert(alert)
	if err != nil {
		log.Printf("Error encoding alert: %v", err)
		return
	}

	select {
	case h.broadcast <- data:
	default:
		log.Println("Broadcast channel full")
	}
}

func (h *Hub) Register() chan *Client {
	return h.register
}

func (h *Hub) Unregister() chan *Client {
	return h.unregister
}

func (h *Hub) ClientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func (h *Hub) sendInitialState(client *Client) {
	if h.store == nil {
		return
	}

	events := h.store.GetSnapshot()
	log.Printf("Sending initial state to client: %d events", len(events))

	for _, event := range events {
		data, err := encodeEvent(event)
		if err != nil {
			log.Printf("Error encoding initial event: %v", err)
			continue
		}

		select {
		case client.send <- data:
		default:
			log.Println("Client send buffer full during initial state")
			return
		}
	}
}
