package ws

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"
	"github.com/jonathan/kubestar/internal/models"
)

const (
	writeWait      = 10 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = (pongWait * 9) / 10
	maxMessageSize = 512 * 1024
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		// In production, validate origin
		origin := r.Header.Get("Origin")
		if origin == "" {
			return true // Allow requests without Origin header (e.g., curl)
		}

		// Allow localhost for development
		if strings.HasPrefix(origin, "http://localhost:") || strings.HasPrefix(origin, "http://127.0.0.1:") {
			return true
		}

		// Allow same origin
		host := r.Host
		if strings.HasPrefix(origin, "http://"+host) || strings.HasPrefix(origin, "https://"+host) {
			return true
		}

		log.Printf("Blocked WebSocket connection from origin: %s", origin)
		return false
	},
}

type Client struct {
	hub  *Hub
	conn *websocket.Conn
	send chan []byte
}

func ServeWs(hub *Hub, w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println("Upgrade error:", err)
		return
	}

	client := &Client{
		hub:  hub,
		conn: conn,
		send: make(chan []byte, 256),
	}

	hub.register <- client

	go client.writePump()
	go client.readPump()
}

func (c *Client) sendMessage(data []byte) {
	select {
	case c.send <- data:
	default:
		log.Println("Client send channel full, dropping message")
	}
}

func (c *Client) sendError(code, message, details string) {
	data, err := encodeError(code, message, details)
	if err != nil {
		log.Printf("Failed to encode error message: %v", err)
		return
	}
	c.sendMessage(data)
}

func (c *Client) readPump() {
	defer func() {
		c.hub.unregister <- c
		c.conn.Close()
	}()

	c.conn.SetReadLimit(maxMessageSize)
	c.conn.SetReadDeadline(time.Now().Add(pongWait))
	c.conn.SetPongHandler(func(string) error {
		c.conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("Read error: %v", err)
			}
			break
		}

		// Handle incoming commands (scale, restart, etc.)
		c.handleCommand(message)
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(pingPeriod)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			w, err := c.conn.NextWriter(websocket.TextMessage)
			if err != nil {
				return
			}
			w.Write(message)

			// Batch pending messages
			n := len(c.send)
			for i := 0; i < n; i++ {
				w.Write([]byte{'\n'})
				w.Write(<-c.send)
			}

			if err := w.Close(); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(writeWait))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}

func (c *Client) handleCommand(message []byte) {
	var cmd struct {
		Action    string `json:"action"`
		Kind      string `json:"kind"`
		Name      string `json:"name"`
		Namespace string `json:"namespace"`
		Replicas  *int32 `json:"replicas,omitempty"`
	}

	if err := json.Unmarshal(message, &cmd); err != nil {
		log.Printf("Invalid command JSON: %v", err)
		c.sendError("INVALID_COMMAND", "Invalid command format", err.Error())
		return
	}

	// Validate required fields
	if cmd.Action == "" {
		c.sendError("MISSING_FIELD", "Action is required", "")
		return
	}
	if cmd.Kind == "" {
		c.sendError("MISSING_FIELD", "Kind is required", "")
		return
	}
	if cmd.Name == "" {
		c.sendError("MISSING_FIELD", "Name is required", "")
		return
	}
	if cmd.Namespace == "" {
		c.sendError("MISSING_FIELD", "Namespace is required", "")
		return
	}

	log.Printf("Received command: %+v", cmd)

	k8sClient := c.hub.K8sClient()
	if k8sClient == nil {
		c.sendError("CLIENT_UNAVAILABLE", "Kubernetes client not available", "")
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	switch cmd.Action {
	case "scale":
		if cmd.Kind == "Deployment" {
			if cmd.Replicas == nil || *cmd.Replicas < 0 {
				c.sendError("INVALID_REPLICAS", "Valid replicas count required", "")
				return
			}
			if err := k8sClient.ScaleDeployment(ctx, cmd.Namespace, cmd.Name, *cmd.Replicas); err != nil {
				log.Printf("Failed to scale deployment: %v", err)
				c.sendError("SCALE_FAILED", "Failed to scale deployment", err.Error())
			} else {
				log.Printf("Scaled deployment %s/%s to %d replicas", cmd.Namespace, cmd.Name, *cmd.Replicas)
				// Success - no response needed, state will be updated via watchers
			}
		} else if cmd.Kind == "StatefulSet" {
			if cmd.Replicas == nil || *cmd.Replicas < 0 {
				c.sendError("INVALID_REPLICAS", "Valid replicas count required", "")
				return
			}
			if err := k8sClient.ScaleStatefulSet(ctx, cmd.Namespace, cmd.Name, *cmd.Replicas); err != nil {
				log.Printf("Failed to scale statefulset: %v", err)
				c.sendError("SCALE_FAILED", "Failed to scale StatefulSet", err.Error())
			} else {
				log.Printf("Scaled StatefulSet %s/%s to %d replicas", cmd.Namespace, cmd.Name, *cmd.Replicas)
				// Success - no response needed, state will be updated via watchers
			}
		} else {
			c.sendError("UNSUPPORTED_KIND", "Scale operation only supported for Deployments and StatefulSets", cmd.Kind)
			return
		}

	case "restart":
		if cmd.Kind == "Deployment" {
			if err := k8sClient.RestartDeployment(ctx, cmd.Namespace, cmd.Name); err != nil {
				log.Printf("Failed to restart deployment: %v", err)
				c.sendError("RESTART_FAILED", "Failed to restart deployment", err.Error())
			} else {
				log.Printf("Restarted deployment %s/%s", cmd.Namespace, cmd.Name)
				// Success - no response needed, state will be updated via watchers
			}
		} else if cmd.Kind == "StatefulSet" {
			if err := k8sClient.RestartStatefulSet(ctx, cmd.Namespace, cmd.Name); err != nil {
				log.Printf("Failed to restart StatefulSet: %v", err)
				c.sendError("RESTART_FAILED", "Failed to restart StatefulSet", err.Error())
			} else {
				log.Printf("Restarted StatefulSet %s/%s", cmd.Namespace, cmd.Name)
				// Success - no response needed, state will be updated via watchers
			}
		} else {
			c.sendError("UNSUPPORTED_KIND", "Restart operation only supported for Deployments and StatefulSets", cmd.Kind)
			return
		}

	case "delete":
		if cmd.Kind != "Pod" {
			c.sendError("UNSUPPORTED_KIND", "Delete operation currently only supported for Pods", cmd.Kind)
			return
		}
		if err := k8sClient.DeletePod(ctx, cmd.Namespace, cmd.Name); err != nil {
			log.Printf("Failed to delete pod: %v", err)
			c.sendError("DELETE_FAILED", "Failed to delete pod", err.Error())
		} else {
			log.Printf("Deleted pod %s/%s", cmd.Namespace, cmd.Name)
			// Success - no response needed, state will be updated via watchers
		}

	default:
		c.sendError("UNKNOWN_ACTION", "Unknown action", cmd.Action)
	}
}

// Message encoding helpers
type wsMessage struct {
	Type    string `json:"type"` // "event", "alert", or "error"
	Payload any    `json:"payload"`
}

type ErrorMessage struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	Details string `json:"details,omitempty"`
}

func encodeEvent(event models.GameEvent) ([]byte, error) {
	msg := wsMessage{
		Type:    "event",
		Payload: event,
	}
	return json.Marshal(msg)
}

func encodeAlert(alert models.Alert) ([]byte, error) {
	msg := wsMessage{
		Type:    "alert",
		Payload: alert,
	}
	return json.Marshal(msg)
}

func encodeError(code, message, details string) ([]byte, error) {
	msg := wsMessage{
		Type: "error",
		Payload: ErrorMessage{
			Code:    code,
			Message: message,
			Details: details,
		},
	}
	return json.Marshal(msg)
}
