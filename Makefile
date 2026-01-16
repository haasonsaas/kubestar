.PHONY: all dev build clean install tauri tauri-dev tauri-build

# Development (web only)
dev: install
	@echo "Starting development servers..."
	@cd web && npm run dev &
	@go run ./cmd/server/main.go

# Install dependencies
install:
	@echo "Installing Go dependencies..."
	@go mod tidy
	@echo "Installing frontend dependencies..."
	@cd web && npm install

# Build for production (web)
build:
	@echo "Building frontend..."
	@cd web && npm run build
	@echo "Building server..."
	@CGO_ENABLED=0 go build -o bin/kubestar ./cmd/server/main.go

# === Tauri Commands ===

# Install Tauri CLI
tauri-setup:
	@echo "Installing Tauri CLI..."
	@cargo install tauri-cli

# Run Tauri in development mode
tauri-dev: install
	@echo "Starting Tauri dev mode..."
	@cd src-tauri && cargo tauri dev

# Build Tauri app for production
tauri-build: build
	@echo "Building Tauri app..."
	@cd src-tauri && cargo tauri build

# Build Go sidecar for Tauri
sidecar:
	@echo "Building Go sidecar..."
	@CGO_ENABLED=0 go build -o src-tauri/binaries/kubestar-server-$(shell rustc -vV | grep host | cut -d' ' -f2) ./cmd/server/main.go

# === Docker ===

# Build Docker image
docker:
	docker build -t kubestar:latest .

# Run with Docker
docker-run:
	docker run -p 8080:8080 -v ~/.kube/config:/root/.kube/config:ro kubestar:latest

# === Testing & Quality ===

# Run tests
test:
	go test ./...
	cd web && npm test 2>/dev/null || true

# Lint
lint:
	@echo "Linting Go..."
	@golangci-lint run ./... 2>/dev/null || go vet ./...
	@echo "Linting TypeScript..."
	@cd web && npm run lint 2>/dev/null || true

# === Utilities ===

# Clean
clean:
	rm -rf bin/
	rm -rf web/dist/
	rm -rf web/node_modules/
	rm -rf src-tauri/target/
	rm -rf src-tauri/binaries/

# Run with local cluster (kind/minikube)
local: build
	./bin/kubestar

# Generate Go mocks (for testing)
mocks:
	@go generate ./...

# Show help
help:
	@echo "Kubestar - Starcraft-style Kubernetes Dashboard"
	@echo ""
	@echo "Commands:"
	@echo "  make dev          - Run web development servers"
	@echo "  make build        - Build web version"
	@echo "  make tauri-dev    - Run Tauri desktop app (dev mode)"
	@echo "  make tauri-build  - Build Tauri desktop app"
	@echo "  make docker       - Build Docker image"
	@echo "  make clean        - Clean build artifacts"
	@echo ""
	@echo "Requirements:"
	@echo "  - Go 1.22+"
	@echo "  - Node.js 20+"
	@echo "  - Rust (for Tauri)"
	@echo "  - kubectl configured"
