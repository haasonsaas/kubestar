package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/jonathan/kubestar/internal/k8s"
	"github.com/jonathan/kubestar/internal/state"
	"github.com/jonathan/kubestar/internal/ws"
)

// securityHeaders adds security headers to all responses
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Prevent clickjacking
		w.Header().Set("X-Frame-Options", "DENY")

		// Prevent MIME type sniffing
		w.Header().Set("X-Content-Type-Options", "nosniff")

		// Enable XSS protection
		w.Header().Set("X-XSS-Protection", "1; mode=block")

		// Referrer policy
		w.Header().Set("Referrer-Policy", "strict-origin-when-cross-origin")

		// Content Security Policy - allow same origin and websockets
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; "+
			"script-src 'self' 'unsafe-inline'; "+
			"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "+
			"font-src 'self' https://fonts.gstatic.com; "+
			"connect-src 'self' ws: wss:; "+
			"img-src 'self' data:;")

		next.ServeHTTP(w, r)
	})
}

func main() {
	log.Println("Starting Kubestar server...")

	// Initialize K8s client
	client, err := k8s.NewClient()
	if err != nil {
		log.Fatalf("Failed to create K8s client: %v", err)
	}
	log.Println("Connected to Kubernetes cluster")

	// Create state store to track current resources
	store := state.NewStore()

	// Create WebSocket hub with store and k8s client
	hub := ws.NewHub(store, client)
	go hub.Run()

	// Create K8s watcher
	watcher := k8s.NewWatcher(client)

	// Start watching and forwarding events
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	if err := watcher.Start(ctx); err != nil {
		log.Fatalf("Failed to start watcher: %v", err)
	}

	// Forward events to WebSocket clients and update state store
	go func() {
		for event := range watcher.Events() {
			store.UpdateFromEvent(event)
			hub.BroadcastEvent(event)
		}
	}()

	go func() {
		for alert := range watcher.Alerts() {
			hub.BroadcastAlert(alert)
		}
	}()

	// HTTP routes
	mux := http.NewServeMux()

	// WebSocket endpoint
	mux.HandleFunc("/ws", func(w http.ResponseWriter, r *http.Request) {
		ws.ServeWs(hub, w, r)
	})

	// Serve static files (frontend)
	fs := http.FileServer(http.Dir("./web/dist"))
	mux.Handle("/", fs)

	// Health check
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		// Only allow GET requests
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		w.Write([]byte(`{"status":"ok","timestamp":"` + time.Now().Format(time.RFC3339) + `"}`))
	})

	// Pod logs endpoint
	mux.HandleFunc("/api/pods/", func(w http.ResponseWriter, r *http.Request) {
		// Only allow GET requests
		if r.Method != http.MethodGet {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		// Parse path: /api/pods/{namespace}/{name}/logs
		path := r.URL.Path[len("/api/pods/"):]
		parts := splitPath(path)
		if len(parts) < 3 || parts[2] != "logs" {
			http.Error(w, "Invalid path format: /api/pods/{namespace}/{name}/logs", http.StatusBadRequest)
			return
		}
		namespace, name := parts[0], parts[1]

		// Validate namespace and name (basic validation)
		if !isValidKubernetesName(namespace) || !isValidKubernetesName(name) {
			http.Error(w, "Invalid namespace or pod name", http.StatusBadRequest)
			return
		}

		// Get tail lines from query param
		tailLines := int64(100)
		if lines := r.URL.Query().Get("lines"); lines != "" {
			if n, err := parseLines(lines); err != nil {
				http.Error(w, "Invalid lines parameter", http.StatusBadRequest)
				return
			} else if n < 1 || n > 1000 {
				http.Error(w, "Lines must be between 1 and 1000", http.StatusBadRequest)
				return
			} else {
				tailLines = n
			}
		}

		logs, err := client.GetPodLogs(r.Context(), namespace, name, tailLines)
		if err != nil {
			log.Printf("Failed to get pod logs for %s/%s: %v", namespace, name, err)
			http.Error(w, "Failed to retrieve logs", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "text/plain")
		w.Header().Set("X-Content-Type-Options", "nosniff") // Override security headers for this endpoint
		w.Write([]byte(logs))
	})

	// Start server
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	server := &http.Server{
		Addr:    ":" + port,
		Handler: securityHeaders(mux),
	}

	// Graceful shutdown
	go func() {
		sigCh := make(chan os.Signal, 1)
		signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
		<-sigCh

		log.Println("Shutting down...")
		watcher.Stop()
		server.Shutdown(context.Background())
	}()

	log.Printf("Server listening on :%s", port)

	// Check for TLS certificates
	certFile := os.Getenv("TLS_CERT")
	keyFile := os.Getenv("TLS_KEY")

	if certFile != "" && keyFile != "" {
		log.Println("Starting server with TLS")
		if err := server.ListenAndServeTLS(certFile, keyFile); err != http.ErrServerClosed {
			log.Fatalf("Server TLS error: %v", err)
		}
	} else {
		log.Println("Starting server without TLS (use TLS_CERT and TLS_KEY environment variables for HTTPS)")
		if err := server.ListenAndServe(); err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}
}

func splitPath(path string) []string {
	parts := strings.Split(path, "/")
	result := make([]string, 0, len(parts))
	for _, p := range parts {
		if p != "" {
			result = append(result, p)
		}
	}
	return result
}

func parseLines(s string) (int64, error) {
	return strconv.ParseInt(s, 10, 64)
}

// isValidKubernetesName validates Kubernetes resource names
func isValidKubernetesName(name string) bool {
	if name == "" || len(name) > 253 {
		return false
	}

	// RFC 1123 label: must consist of lower case alphanumeric characters, '-' or '.',
	// and must start and end with an alphanumeric character
	for i, r := range name {
		if !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '-' || r == '.') {
			return false
		}
		if i == 0 && !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9')) {
			return false
		}
		if i == len(name)-1 && !((r >= 'a' && r <= 'z') || (r >= '0' && r <= '9')) {
			return false
		}
	}

	return true
}
