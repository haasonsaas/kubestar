import { Container, Graphics, Application } from 'pixi.js'
import type { NodeState, PodState, DeploymentState, StatefulSetState, ServiceState } from '../state/store'

export class Minimap {
  private container: Container
  private background: Graphics
  private nodeMarkers: Graphics
  private podMarkers: Graphics
  private deploymentMarkers: Graphics
  private statefulSetMarkers: Graphics
  private serviceMarkers: Graphics
  private viewport: Graphics

  private readonly WIDTH = 200
  private readonly HEIGHT = 150

  // World bounds for mapping
  private worldMinX = -100
  private worldMaxX = 2000
  private worldMinY = -50
  private worldMaxY = 800

  // Dragging state
  private isDragging = false

  // Callback for viewport click/drag
  onViewportClick: ((worldX: number, worldY: number) => void) | null = null

  constructor(_app: Application) {
    this.container = new Container()

    // Background - SC2 style dark tactical map with gradient feel
    this.background = new Graphics()
    this.background.rect(0, 0, this.WIDTH, this.HEIGHT)
    this.background.fill({ color: 0x040608 }) // Very dark
    this.background.stroke({ color: 0x2a4060, width: 2 })

    // Grid overlay for tactical feel - finer grid
    for (let x = 0; x < this.WIDTH; x += 25) {
      this.background.moveTo(x, 0)
      this.background.lineTo(x, this.HEIGHT)
    }
    for (let y = 0; y < this.HEIGHT; y += 25) {
      this.background.moveTo(0, y)
      this.background.lineTo(this.WIDTH, y)
    }
    this.background.stroke({ color: 0x0c1825, width: 1 })

    // Scanline effect
    for (let y = 0; y < this.HEIGHT; y += 3) {
      this.background.moveTo(0, y)
      this.background.lineTo(this.WIDTH, y)
    }
    this.background.stroke({ color: 0x000000, width: 1, alpha: 0.1 })

    this.container.addChild(this.background)

    // Deployment markers layer
    this.deploymentMarkers = new Graphics()
    this.container.addChild(this.deploymentMarkers)

    // StatefulSet markers layer
    this.statefulSetMarkers = new Graphics()
    this.container.addChild(this.statefulSetMarkers)

    // Service markers layer
    this.serviceMarkers = new Graphics()
    this.container.addChild(this.serviceMarkers)

    // Node markers layer
    this.nodeMarkers = new Graphics()
    this.container.addChild(this.nodeMarkers)

    // Pod markers layer
    this.podMarkers = new Graphics()
    this.container.addChild(this.podMarkers)

    // Viewport indicator
    this.viewport = new Graphics()
    this.container.addChild(this.viewport)

    // Make interactive - support dragging
    this.container.eventMode = 'static'
    this.container.cursor = 'crosshair'

    this.container.on('pointerdown', (e) => {
      this.isDragging = true
      this.handleMinimapClick(e)
    })

    this.container.on('pointermove', (e) => {
      if (this.isDragging) {
        this.handleMinimapClick(e)
      }
    })

    this.container.on('pointerup', () => {
      this.isDragging = false
    })

    this.container.on('pointerupoutside', () => {
      this.isDragging = false
    })
  }

  private handleMinimapClick(e: any) {
    const localPos = e.getLocalPosition(this.container)
    const worldX = this.mapToWorldX(localPos.x)
    const worldY = this.mapToWorldY(localPos.y)

    if (this.onViewportClick) {
      this.onViewportClick(worldX, worldY)
    }
  }

  getContainer(): Container {
    return this.container
  }

  setPosition(x: number, y: number) {
    this.container.x = x
    this.container.y = y
  }

  updateNodes(nodes: Map<string, NodeState>) {
    this.nodeMarkers.clear()

    let index = 0
    for (const node of nodes.values()) {
      // Map node position to minimap
      const worldX = 450 + index * 500  // Match NODE_START_X from Game.ts
      const worldY = 280

      const mapX = this.mapToMinimapX(worldX)
      const mapY = this.mapToMinimapY(worldY)

      // SC2-style base marker - bright green square with glow
      const size = 8

      // Glow effect
      this.nodeMarkers.rect(mapX - size - 2, mapY - size - 2, (size + 2) * 2, (size + 2) * 2)
      this.nodeMarkers.fill({ color: node.ready ? 0x00ff00 : 0xff3333, alpha: 0.3 })

      // Main marker
      this.nodeMarkers.rect(mapX - size, mapY - size, size * 2, size * 2)
      this.nodeMarkers.fill({ color: node.ready ? 0x00ff00 : 0xff3333 })

      // Inner highlight
      this.nodeMarkers.rect(mapX - size + 2, mapY - size + 2, size * 2 - 4, size * 2 - 4)
      this.nodeMarkers.fill({ color: 0xffffff, alpha: 0.3 })

      index++
    }

    // Update world bounds based on nodes
    if (nodes.size > 0) {
      this.worldMaxX = Math.max(2000, 450 + nodes.size * 500 + 200)
    }
  }

  updatePods(pods: Map<string, PodState>, nodes: Map<string, NodeState>) {
    this.podMarkers.clear()

    // Build node position map - match Game.ts layout
    const nodePositions = new Map<string, { x: number; y: number }>()
    let index = 0
    for (const node of nodes.values()) {
      nodePositions.set(node.name, { x: 450 + index * 500, y: 280 })
      index++
    }

    // Group pods by node
    const podsByNode = new Map<string, PodState[]>()
    for (const pod of pods.values()) {
      const list = podsByNode.get(pod.nodeName) || []
      list.push(pod)
      podsByNode.set(pod.nodeName, list)
    }

    // Draw pods as SC2-style unit dots
    for (const [nodeName, nodePods] of podsByNode) {
      const nodePos = nodePositions.get(nodeName)
      if (!nodePos) continue

      nodePods.forEach((pod, i) => {
        const cols = 6  // Match Game.ts
        const col = i % cols
        const row = Math.floor(i / cols)
        const offsetX = (col - cols / 2) * 48  // Match Game.ts spacing
        const offsetY = 140 + row * 48

        const worldX = nodePos.x + offsetX
        const worldY = nodePos.y + offsetY

        const mapX = this.mapToMinimapX(worldX)
        const mapY = this.mapToMinimapY(worldY)

        // SC2 colors: Green for player units, yellow for pending, red for failed
        let color = 0x00ff00  // Bright green like SC2 player units
        if (pod.phase === 'Running') {
          color = pod.ready ? 0x00ff00 : 0xffaa00
        } else if (pod.phase === 'Pending') {
          color = 0xffaa00
        } else if (pod.phase === 'Failed') {
          color = 0xff3333
        }

        // Slightly larger dots for visibility
        this.podMarkers.circle(mapX, mapY, 2)
        this.podMarkers.fill({ color })
      })
    }
  }

  updateViewport(cameraX: number, cameraY: number, zoom: number, screenWidth: number, screenHeight: number) {
    this.viewport.clear()

    // Calculate visible world area
    const visibleWidth = screenWidth / zoom
    const visibleHeight = screenHeight / zoom
    const worldViewX = -cameraX / zoom
    const worldViewY = -cameraY / zoom

    // Map to minimap coordinates
    const mapX = this.mapToMinimapX(worldViewX)
    const mapY = this.mapToMinimapY(worldViewY)
    const mapW = (visibleWidth / (this.worldMaxX - this.worldMinX)) * this.WIDTH
    const mapH = (visibleHeight / (this.worldMaxY - this.worldMinY)) * this.HEIGHT

    const clampedW = Math.min(mapW, this.WIDTH - mapX)
    const clampedH = Math.min(mapH, this.HEIGHT - mapY)

    // SC2-style white viewport rectangle with subtle fill
    this.viewport.rect(mapX, mapY, clampedW, clampedH)
    this.viewport.fill({ color: 0xffffff, alpha: 0.05 })
    this.viewport.stroke({ color: 0xffffff, width: 1.5 })

    // Corner accents
    const cornerSize = 4
    // Top-left
    this.viewport.moveTo(mapX, mapY + cornerSize)
    this.viewport.lineTo(mapX, mapY)
    this.viewport.lineTo(mapX + cornerSize, mapY)
    // Top-right
    this.viewport.moveTo(mapX + clampedW - cornerSize, mapY)
    this.viewport.lineTo(mapX + clampedW, mapY)
    this.viewport.lineTo(mapX + clampedW, mapY + cornerSize)
    // Bottom-left
    this.viewport.moveTo(mapX, mapY + clampedH - cornerSize)
    this.viewport.lineTo(mapX, mapY + clampedH)
    this.viewport.lineTo(mapX + cornerSize, mapY + clampedH)
    // Bottom-right
    this.viewport.moveTo(mapX + clampedW - cornerSize, mapY + clampedH)
    this.viewport.lineTo(mapX + clampedW, mapY + clampedH)
    this.viewport.lineTo(mapX + clampedW, mapY + clampedH - cornerSize)
    this.viewport.stroke({ color: 0xffffff, width: 2 })
  }

  private mapToMinimapX(worldX: number): number {
    return ((worldX - this.worldMinX) / (this.worldMaxX - this.worldMinX)) * this.WIDTH
  }

  private mapToMinimapY(worldY: number): number {
    return ((worldY - this.worldMinY) / (this.worldMaxY - this.worldMinY)) * this.HEIGHT
  }

  private mapToWorldX(mapX: number): number {
    return (mapX / this.WIDTH) * (this.worldMaxX - this.worldMinX) + this.worldMinX
  }

  private mapToWorldY(mapY: number): number {
    return (mapY / this.HEIGHT) * (this.worldMaxY - this.worldMinY) + this.worldMinY
  }

  updateDeployments(deployments: Map<string, DeploymentState>) {
    this.deploymentMarkers.clear()

    // Deployments are positioned on the left side (x = 60)
    let index = 0
    for (const deploy of deployments.values()) {
      const worldX = 60
      const worldY = 80 + index * 95

      const mapX = this.mapToMinimapX(worldX)
      const mapY = this.mapToMinimapY(worldY)

      // Purple diamond for deployments
      const size = 4
      this.deploymentMarkers.moveTo(mapX, mapY - size)
      this.deploymentMarkers.lineTo(mapX + size, mapY)
      this.deploymentMarkers.lineTo(mapX, mapY + size)
      this.deploymentMarkers.lineTo(mapX - size, mapY)
      this.deploymentMarkers.closePath()

      const healthy = deploy.readyReplicas === deploy.replicas
      this.deploymentMarkers.fill({ color: healthy ? 0xaa66ff : 0xff6666 })

      index++
    }
  }

  updateStatefulSets(statefulSets: Map<string, StatefulSetState>) {
    this.statefulSetMarkers.clear()

    // StatefulSets are positioned on the left side, below deployments
    const deploymentCount = 0 // We'll need to pass this or calculate it
    let index = 0
    for (const ss of statefulSets.values()) {
      const worldX = 60
      const worldY = 80 + (deploymentCount + index) * 95

      const mapX = this.mapToMinimapX(worldX)
      const mapY = this.mapToMinimapY(worldY)

      // Orange triangle for StatefulSets (storage-like)
      const size = 4
      this.statefulSetMarkers.moveTo(mapX, mapY - size)
      this.statefulSetMarkers.lineTo(mapX + size, mapY + size)
      this.statefulSetMarkers.lineTo(mapX - size, mapY + size)
      this.statefulSetMarkers.closePath()

      const healthy = ss.readyReplicas === ss.replicas
      this.statefulSetMarkers.fill({ color: healthy ? 0xffaa00 : 0xff6666 })

      index++
    }
  }

  updateServices(services: Map<string, ServiceState>) {
    this.serviceMarkers.clear()

    // Services are positioned on the right side (x = 800)
    let index = 0
    for (const _service of services.values()) {
      const worldX = 800
      const worldY = 100 + index * 70

      const mapX = this.mapToMinimapX(worldX)
      const mapY = this.mapToMinimapY(worldY)

      // Cyan triangle for services
      const size = 4
      this.serviceMarkers.moveTo(mapX, mapY - size)
      this.serviceMarkers.lineTo(mapX + size, mapY + size)
      this.serviceMarkers.lineTo(mapX - size, mapY + size)
      this.serviceMarkers.closePath()
      this.serviceMarkers.fill({ color: 0x00ccff })

      index++
    }
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}
