import { Application, Container, Graphics, type FederatedPointerEvent } from 'pixi.js'
import { NodeSprite } from './entities/Node'
import { PodSprite } from './entities/Pod'
import { DeploymentSprite } from './entities/Deployment'
import { StatefulSetSprite } from './entities/StatefulSet'
import { ServiceSprite } from './entities/Service'
import { SelectionManager } from './Selection'
import { Minimap } from './Minimap'
import { ParticleSystem } from './Particles'
import { audio } from './Audio'
import type { GameState, PodState, NodeState, DeploymentState, StatefulSetState, ServiceState } from '../state/store'

export class Game {
  private app!: Application
  private worldContainer!: Container
  private uiContainer!: Container
  private nodeSprites: Map<string, NodeSprite> = new Map()
  private podSprites: Map<string, PodSprite> = new Map()
  private deploymentSprites: Map<string, DeploymentSprite> = new Map()
  private statefulSetSprites: Map<string, StatefulSetSprite> = new Map()
  private serviceSprites: Map<string, ServiceSprite> = new Map()
  private connectionLines!: Graphics
  private gridLayer!: Graphics
  private fogLayer!: Graphics
  private gridPhase = 0
  private scanLineY = 0
  private scanLineActive = false
  private previousCpuValues: Map<string, number> = new Map()
  private fogDrawn = false

  // Systems
  private selection!: SelectionManager
  private minimap!: Minimap
  private particles!: ParticleSystem

  // Camera/viewport
  private cameraX = 0
  private cameraY = 0
  private targetCameraX = 0
  private targetCameraY = 0
  private zoom = 1
  private targetZoom = 1
  private hasInitializedCamera = false
  private readonly CAMERA_LERP = 0.15

  // Layout constants - increased for better visibility
  private readonly NODE_SPACING = 500
  private readonly NODE_START_X = 450  // Move node more to center
  private readonly NODE_START_Y = 280
  private readonly BOTTOM_PANEL_HEIGHT = 185

  // Get available canvas height (accounting for bottom panel)
  private getCanvasHeight(): number {
    return window.innerHeight - this.BOTTOM_PANEL_HEIGHT
  }

  async init() {
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement

    this.app = new Application()
    await this.app.init({
      canvas,
      width: window.innerWidth,
      height: this.getCanvasHeight(),
      backgroundColor: 0x050810,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
    })

    // World container for camera transforms
    this.worldContainer = new Container()
    this.worldContainer.sortableChildren = true
    this.app.stage.addChild(this.worldContainer)

    // Background hex grid layer (lowest z-index)
    this.gridLayer = new Graphics()
    this.gridLayer.zIndex = -10
    this.worldContainer.addChild(this.gridLayer)

    // Connection lines layer (drawn below entities)
    this.connectionLines = new Graphics()
    this.connectionLines.zIndex = -1
    this.worldContainer.addChild(this.connectionLines)

    // Fog of war layer (on top of everything in world)
    this.fogLayer = new Graphics()
    this.fogLayer.zIndex = 1000
    this.worldContainer.addChild(this.fogLayer)

    // UI container (doesn't move with camera)
    this.uiContainer = new Container()
    this.app.stage.addChild(this.uiContainer)

    // Initialize systems
    this.selection = new SelectionManager(this.app.stage)
    this.particles = new ParticleSystem(this.worldContainer)
    this.minimap = new Minimap(this.app)

    // Position minimap inside the bottom panel minimap div
    const minimapContainer = this.minimap.getContainer()
    const minimapDiv = document.getElementById('minimap')
    if (minimapDiv) {
      const rect = minimapDiv.getBoundingClientRect()
      minimapContainer.x = rect.left + 4
      minimapContainer.y = rect.top + 4
    }
    this.uiContainer.addChild(minimapContainer)

    // Minimap click to pan camera (smoothly)
    this.minimap.onViewportClick = (worldX, worldY) => {
      this.targetCameraX = -worldX * this.targetZoom + window.innerWidth / 2
      this.targetCameraY = -worldY * this.targetZoom + this.getCanvasHeight() / 2
    }

    // Handle resize
    window.addEventListener('resize', () => {
      this.app.renderer.resize(window.innerWidth, this.getCanvasHeight())
      // Reposition minimap
      const minimapDiv = document.getElementById('minimap')
      if (minimapDiv) {
        const rect = minimapDiv.getBoundingClientRect()
        minimapContainer.x = rect.left + 4
        minimapContainer.y = rect.top + 4
      }
    })

    // Set up controls
    this.setupCameraControls()
    this.setupSelectionControls()
    this.setupKeyboardControls()

    // Start render loop
    this.app.ticker.add(() => this.render())
  }

  private setupCameraControls() {
    let isDragging = false
    let lastX = 0
    let lastY = 0

    // Track mouse for camera dragging
    window.addEventListener('mousemove', (e: MouseEvent) => {
      if (isDragging) {
        this.targetCameraX += e.clientX - lastX
        this.targetCameraY += e.clientY - lastY
        lastX = e.clientX
        lastY = e.clientY
      }
    })

    this.app.canvas.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button === 1 || e.button === 2) {
        isDragging = true
        lastX = e.clientX
        lastY = e.clientY
      }
    })

    window.addEventListener('mouseup', () => {
      isDragging = false
    })

    // Zoom with scroll wheel - zoom toward cursor position
    this.app.canvas.addEventListener('wheel', (e: WheelEvent) => {
      e.preventDefault()
      const zoomDelta = e.deltaY > 0 ? 0.9 : 1.1
      const newZoom = Math.max(0.25, Math.min(2.5, this.targetZoom * zoomDelta))

      // Zoom toward cursor position
      const worldX = (e.clientX - this.cameraX) / this.zoom
      const worldY = (e.clientY - this.cameraY) / this.zoom

      this.targetZoom = newZoom

      // Adjust camera to keep cursor position stable
      this.targetCameraX = e.clientX - worldX * newZoom
      this.targetCameraY = e.clientY - worldY * newZoom
    })

    // Prevent context menu
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  private updateEdgePan() {
    // Edge panning disabled - use right-click drag or arrow keys to pan instead
    return
  }

  private setupSelectionControls() {
    let isBoxSelecting = false

    this.app.canvas.addEventListener('mousedown', (e: MouseEvent) => {
      if (e.button === 0) {
        // Left click - start box select (use screen coordinates)
        isBoxSelecting = true
        this.selection.startBoxSelect(e.clientX, e.clientY)
      }
    })

    window.addEventListener('mousemove', (e: MouseEvent) => {
      if (isBoxSelecting) {
        this.selection.updateBoxSelect(e.clientX, e.clientY)
      }
    })

    window.addEventListener('mouseup', (e: MouseEvent) => {
      if (isBoxSelecting) {
        isBoxSelecting = false
        this.selection.endBoxSelect(e.shiftKey)
        audio.playSelect()
      }
    })
  }

  private setupKeyboardControls() {
    const keysPressed = new Set<string>()

    document.addEventListener('keydown', (e) => {
      keysPressed.add(e.key)

      // Ctrl+number to assign control group
      if (e.ctrlKey && e.key >= '0' && e.key <= '9') {
        const num = parseInt(e.key)
        this.selection.assignControlGroup(num)
        audio.playCommand()
        return
      }

      // Number to recall control group
      if (e.key >= '0' && e.key <= '9') {
        const num = parseInt(e.key)
        this.selection.recallControlGroup(num, e.shiftKey)
        audio.playSelect()
        return
      }

      // Escape to clear selection
      if (e.key === 'Escape') {
        this.selection.clearSelection()
      }

      // Spacebar to center on selection
      if (e.key === ' ') {
        e.preventDefault()
        this.centerOnSelection()
      }

      // Home key to reset camera
      if (e.key === 'Home') {
        this.targetCameraX = 0
        this.targetCameraY = 0
        this.targetZoom = 1
      }
    })

    document.addEventListener('keyup', (e) => {
      keysPressed.delete(e.key)
    })

    // Arrow key panning (checked every frame)
    this.app.ticker.add(() => {
      const panSpeed = 12

      if (keysPressed.has('ArrowLeft') || keysPressed.has('a')) {
        this.targetCameraX += panSpeed
      }
      if (keysPressed.has('ArrowRight') || keysPressed.has('d')) {
        this.targetCameraX -= panSpeed
      }
      if (keysPressed.has('ArrowUp') || keysPressed.has('w')) {
        this.targetCameraY += panSpeed
      }
      if (keysPressed.has('ArrowDown') || keysPressed.has('s')) {
        this.targetCameraY -= panSpeed
      }
    })
  }

  // Convert screen coordinates to world coordinates
  screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    return {
      x: (screenX - this.cameraX) / this.zoom,
      y: (screenY - this.cameraY) / this.zoom,
    }
  }

  private centerOnSelection() {
    const selected = this.selection.getSelectedUnits()
    if (selected.length === 0) return

    let sumX = 0
    let sumY = 0
    let count = 0

    for (const uid of selected) {
      // Check pods
      const pod = this.podSprites.get(uid)
      if (pod) {
        sumX += pod.container.x
        sumY += pod.container.y
        count++
        continue
      }
      // Check deployments
      const deploy = this.deploymentSprites.get(uid)
      if (deploy) {
        sumX += deploy.container.x
        sumY += deploy.container.y
        count++
        continue
      }
      // Check services
      const service = this.serviceSprites.get(uid)
      if (service) {
        sumX += service.container.x
        sumY += service.container.y
        count++
      }
    }

    if (count > 0) {
      const centerX = sumX / count
      const centerY = sumY / count
      this.targetCameraX = -centerX * this.targetZoom + window.innerWidth / 2
      this.targetCameraY = -centerY * this.targetZoom + this.getCanvasHeight() / 2
    }
  }

  updateEntities(state: GameState) {
    // Calculate pod counts per node
    const podCountsByNode = this.calculatePodCountsByNode(state.pods)

    this.updateNodes(state.nodes, podCountsByNode)
    this.updatePods(state.pods)
    this.updateDeployments(state.deployments)
    this.updateStatefulSets(state.statefulSets)
    this.updateServices(state.services)

    // Update minimap
    this.minimap.updateNodes(state.nodes)
    this.minimap.updatePods(state.pods, state.nodes)
    this.minimap.updateDeployments(state.deployments)
    this.minimap.updateStatefulSets(state.statefulSets)
    this.minimap.updateServices(state.services)
  }

  private calculatePodCountsByNode(pods: Map<string, PodState>): Map<string, number> {
    const counts = new Map<string, number>()
    for (const pod of pods.values()) {
      if (pod.nodeName) {
        counts.set(pod.nodeName, (counts.get(pod.nodeName) || 0) + 1)
      }
    }
    return counts
  }

  private updateNodes(nodes: Map<string, NodeState>, podCountsByNode: Map<string, number>) {
    // Remove deleted nodes
    for (const [uid, sprite] of this.nodeSprites) {
      if (!nodes.has(uid)) {
        this.worldContainer.removeChild(sprite.container)
        sprite.destroy()
        this.nodeSprites.delete(uid)
      }
    }

    // Add/update nodes
    let index = 0
    for (const [uid, node] of nodes) {
      let sprite = this.nodeSprites.get(uid)

      if (!sprite) {
        sprite = new NodeSprite(node)
        this.nodeSprites.set(uid, sprite)
        this.worldContainer.addChild(sprite.container)
      }

      // Position nodes in a row - centered in viewport
      const x = this.NODE_START_X + index * this.NODE_SPACING
      const y = this.NODE_START_Y
      sprite.setPosition(x, y)

      // Update with calculated pod count
      const podCount = podCountsByNode.get(node.name) || 0
      sprite.update({ ...node, podCount })

      // Center camera on first node on initial load
      if (!this.hasInitializedCamera && index === 0) {
        this.hasInitializedCamera = true
        // Center the view on the node with some offset for deployments on left
        this.cameraX = -x + window.innerWidth / 2 - 100
        this.cameraY = -y + this.getCanvasHeight() / 2 - 50
        this.targetCameraX = this.cameraX
        this.targetCameraY = this.cameraY
      }

      index++
    }
  }

  private updatePods(pods: Map<string, PodState>) {
    const selectedNamespace = (window as any).__selectedNamespace

    // Remove deleted pods
    for (const [uid, sprite] of this.podSprites) {
      if (!pods.has(uid)) {
        // Death effect
        this.particles.emitDeath(sprite.container.x, sprite.container.y)
        audio.playDeath()

        sprite.playDeathAnimation(() => {
          this.worldContainer.removeChild(sprite.container)
          sprite.destroy()
        })
        this.podSprites.delete(uid)
        this.selection.unregisterSelectable(uid)
      }
    }

    // Group pods by node
    const podsByNode = new Map<string, PodState[]>()
    for (const [, pod] of pods) {
      // Filter by namespace if selected
      if (selectedNamespace && pod.namespace !== selectedNamespace) continue

      const nodePods = podsByNode.get(pod.nodeName) || []
      nodePods.push(pod)
      podsByNode.set(pod.nodeName, nodePods)
    }

    // Position pods around their nodes
    for (const [nodeName, nodePods] of podsByNode) {
      const nodeSprite = Array.from(this.nodeSprites.values()).find(
        (n) => n.data.name === nodeName
      )

      if (!nodeSprite) continue

      const nodeX = nodeSprite.container.x
      const nodeY = nodeSprite.container.y

      nodePods.forEach((pod, i) => {
        let sprite = this.podSprites.get(pod.uid)
        const isNew = !sprite

        if (!sprite) {
          sprite = new PodSprite(pod)
          this.podSprites.set(pod.uid, sprite)
          this.worldContainer.addChild(sprite.container)
          sprite.playSpawnAnimation()

          // Register for selection
          this.selection.registerSelectable(pod.uid, {
            container: sprite.container,
            data: { uid: pod.uid, kind: 'Pod' },
            setSelected: (selected) => sprite!.setSelected(selected),
          })

          // Click to select
          sprite.container.on('pointertap', (e: FederatedPointerEvent) => {
            this.selection.clickSelect(pod.uid, e.shiftKey)
            audio.playSelect()
            // Click ripple effect
            this.particles.emitRipple(sprite!.container.x, sprite!.container.y)
          })
        }

        // Arrange pods in a grid below the node - increased spacing for larger hexagons
        const cols = 6
        const col = i % cols
        const row = Math.floor(i / cols)
        const offsetX = (col - cols / 2) * 48
        const offsetY = 140 + row * 48

        sprite.setTargetPosition(nodeX + offsetX, nodeY + offsetY)
        sprite.update(pod)

        // Spawn effect for new pods
        if (isNew) {
          this.particles.emitSpawn(nodeX + offsetX, nodeY + offsetY)
          audio.playSpawn()
        }

        // Detect CPU spikes and emit energy burst
        const prevCpu = this.previousCpuValues.get(pod.uid) || 0
        const currentCpu = pod.cpuUsage || 0
        if (currentCpu > prevCpu + 50) {
          // CPU spike of >50m detected
          const intensity = Math.min(1, (currentCpu - prevCpu) / 200)
          this.particles.emitEnergyBurst(
            nodeX + offsetX,
            nodeY + offsetY,
            intensity
          )
        }
        this.previousCpuValues.set(pod.uid, currentCpu)
      })
    }
  }

  private updateDeployments(deployments: Map<string, DeploymentState>) {
    // Remove deleted deployments
    for (const [uid, sprite] of this.deploymentSprites) {
      if (!deployments.has(uid)) {
        this.worldContainer.removeChild(sprite.container)
        sprite.destroy()
        this.deploymentSprites.delete(uid)
        this.selection.unregisterSelectable(uid)
      }
    }

    // Position deployments on the left side
    let index = 0
    for (const [uid, deploy] of deployments) {
      let sprite = this.deploymentSprites.get(uid)

      if (!sprite) {
        sprite = new DeploymentSprite(deploy)
        this.deploymentSprites.set(uid, sprite)
        this.worldContainer.addChild(sprite.container)

        // Register for selection
        this.selection.registerSelectable(uid, {
          container: sprite.container,
          data: { uid: deploy.uid, kind: 'Deployment' },
          setSelected: (selected) => sprite!.setSelected(selected),
        })

        // Click to select
        sprite.container.on('pointertap', (e: FederatedPointerEvent) => {
          this.selection.clickSelect(uid, e.shiftKey)
          audio.playSelect()
          this.particles.emitRipple(sprite!.container.x, sprite!.container.y)
        })
      }

      // Position deployments on left side with more spacing
      const x = 60
      const y = 80 + index * 95  // Increased spacing from 80 to 95
      sprite.setPosition(x, y)
      sprite.update(deploy)

      index++
    }
  }

  private updateStatefulSets(statefulSets: Map<string, StatefulSetState>) {
    // Remove deleted statefulsets
    for (const [uid, sprite] of this.statefulSetSprites) {
      if (!statefulSets.has(uid)) {
        this.worldContainer.removeChild(sprite.container)
        sprite.destroy()
        this.statefulSetSprites.delete(uid)
        this.selection.unregisterSelectable(uid)
      }
    }

    // Position statefulsets on the left side, below deployments
    let index = 0
    for (const [uid, ss] of statefulSets) {
      let sprite = this.statefulSetSprites.get(uid)

      if (!sprite) {
        sprite = new StatefulSetSprite(ss)
        this.statefulSetSprites.set(uid, sprite)
        this.worldContainer.addChild(sprite.container)

        // Register for selection
        this.selection.registerSelectable(uid, {
          container: sprite.container,
          data: { uid: ss.uid, kind: 'StatefulSet' },
          setSelected: (selected) => sprite!.setSelected(selected),
        })

        // Click to select
        sprite.container.on('pointertap', (e: FederatedPointerEvent) => {
          this.selection.clickSelect(uid, e.shiftKey)
          audio.playSelect()
          this.particles.emitRipple(sprite!.container.x, sprite!.container.y)
        })
      }

      // Position statefulsets on left side, below deployments
      const deploymentCount = this.deploymentSprites.size
      const x = 60
      const y = 80 + (deploymentCount + index) * 95
      sprite.setPosition(x, y)
      sprite.update(ss)

      index++
    }
  }

  private updateServices(services: Map<string, ServiceState>) {
    // Remove deleted services
    for (const [uid, sprite] of this.serviceSprites) {
      if (!services.has(uid)) {
        this.worldContainer.removeChild(sprite.container)
        sprite.destroy()
        this.serviceSprites.delete(uid)
        this.selection.unregisterSelectable(uid)
      }
    }

    // Position services on the right side of the screen
    let index = 0
    for (const [uid, service] of services) {
      let sprite = this.serviceSprites.get(uid)

      if (!sprite) {
        sprite = new ServiceSprite(service)
        this.serviceSprites.set(uid, sprite)
        this.worldContainer.addChild(sprite.container)

        // Register for selection
        this.selection.registerSelectable(uid, {
          container: sprite.container,
          data: { uid: service.uid, kind: 'Service' },
          setSelected: (selected) => sprite!.setSelected(selected),
        })

        // Click to select
        sprite.container.on('pointertap', (e: FederatedPointerEvent) => {
          this.selection.clickSelect(uid, e.shiftKey)
          audio.playSelect()
          this.particles.emitRipple(sprite!.container.x, sprite!.container.y)
        })
      }

      // Position services on right side, below the node
      const x = 800  // Right side position
      const y = 100 + index * 70
      sprite.setPosition(x, y)
      sprite.update(service)

      index++
    }
  }

  private render() {
    // Edge panning
    this.updateEdgePan()

    // Smooth camera movement with lerping
    this.cameraX += (this.targetCameraX - this.cameraX) * this.CAMERA_LERP
    this.cameraY += (this.targetCameraY - this.cameraY) * this.CAMERA_LERP
    this.zoom += (this.targetZoom - this.zoom) * this.CAMERA_LERP

    // Apply camera transform
    this.worldContainer.x = this.cameraX
    this.worldContainer.y = this.cameraY
    this.worldContainer.scale.set(this.zoom)

    // Draw background grid
    this.drawGrid()

    // Draw connections between deployments and pods
    this.drawConnections()

    // Draw fog of war
    this.drawFog()

    // Update all sprite animations
    for (const sprite of this.podSprites.values()) {
      sprite.tick()
    }
    for (const sprite of this.nodeSprites.values()) {
      sprite.tick()
    }
    for (const sprite of this.deploymentSprites.values()) {
      sprite.tick()
    }
    for (const sprite of this.serviceSprites.values()) {
      sprite.tick()
    }

    // Update particles
    this.particles.update()

    // Update minimap viewport indicator
    this.minimap.updateViewport(
      this.cameraX,
      this.cameraY,
      this.zoom,
      window.innerWidth,
      this.getCanvasHeight()
    )

    // Selection sparkles
    for (const uid of this.selection.getSelectedUnits()) {
      const sprite = this.podSprites.get(uid)
      if (sprite) {
        this.particles.emitSelectionSparkle(sprite.container.x, sprite.container.y)
      }
    }
  }

  private connectionAnimPhase = 0

  private drawGrid() {
    this.gridLayer.clear()
    this.gridPhase += 0.008

    const gridSize = 60
    const startX = -200
    const startY = -200
    const endX = 1800
    const endY = 1400

    // Draw hex grid pattern
    const hexHeight = gridSize * 0.866 // sqrt(3)/2

    for (let row = 0; row < (endY - startY) / hexHeight; row++) {
      for (let col = 0; col < (endX - startX) / gridSize; col++) {
        const offsetX = row % 2 === 0 ? 0 : gridSize / 2
        const x = startX + col * gridSize + offsetX
        const y = startY + row * hexHeight

        // Calculate distance from center for radial pulse effect
        const centerX = 800
        const centerY = 500
        const dx = x - centerX
        const dy = y - centerY
        const dist = Math.sqrt(dx * dx + dy * dy)

        // Pulsing alpha based on distance and time
        const wave = Math.sin(this.gridPhase * 2 - dist * 0.003) * 0.5 + 0.5
        const baseAlpha = 0.06 + wave * 0.06

        // Draw hex corners as dots
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI / 3) * i
          const dotX = x + Math.cos(angle) * 8
          const dotY = y + Math.sin(angle) * 8

          this.gridLayer.circle(dotX, dotY, 1)
          this.gridLayer.fill({ color: 0x00ffaa, alpha: baseAlpha })
        }

        // Draw thin lines between hex points
        for (let i = 0; i < 6; i++) {
          const angle1 = (Math.PI / 3) * i
          const angle2 = (Math.PI / 3) * ((i + 1) % 6)
          const x1 = x + Math.cos(angle1) * 8
          const y1 = y + Math.sin(angle1) * 8
          const x2 = x + Math.cos(angle2) * 8
          const y2 = y + Math.sin(angle2) * 8

          this.gridLayer.moveTo(x1, y1)
          this.gridLayer.lineTo(x2, y2)
          this.gridLayer.stroke({ color: 0x00ffaa, alpha: baseAlpha * 0.5, width: 0.5 })
        }
      }
    }

    // Scan line effect
    if (Math.random() < 0.002 && !this.scanLineActive) {
      this.scanLineActive = true
      this.scanLineY = startY
    }

    if (this.scanLineActive) {
      this.scanLineY += 8
      if (this.scanLineY > endY) {
        this.scanLineActive = false
      } else {
        // Draw horizontal scan line
        this.gridLayer.moveTo(startX, this.scanLineY)
        this.gridLayer.lineTo(endX, this.scanLineY)
        this.gridLayer.stroke({ color: 0x00ff88, alpha: 0.3, width: 1 })

        // Glow effect
        this.gridLayer.moveTo(startX, this.scanLineY)
        this.gridLayer.lineTo(endX, this.scanLineY)
        this.gridLayer.stroke({ color: 0x00ff88, alpha: 0.1, width: 4 })

        // Emit scan particles
        this.particles.emitScanLine(this.scanLineY, endX - startX, startX)
      }
    }
  }

  private drawFog() {
    // Simple static vignette - only draw once
    if (this.fogDrawn) return
    this.fogDrawn = true

    const fogColor = 0x020408

    // Just draw corner shadows for a subtle vignette effect
    // Top-left corner
    this.fogLayer.rect(-400, -400, 300, 300)
    this.fogLayer.fill({ color: fogColor, alpha: 0.5 })

    // Top-right corner
    this.fogLayer.rect(1700, -400, 500, 300)
    this.fogLayer.fill({ color: fogColor, alpha: 0.5 })

    // Bottom-left corner
    this.fogLayer.rect(-400, 1300, 300, 500)
    this.fogLayer.fill({ color: fogColor, alpha: 0.5 })

    // Bottom-right corner
    this.fogLayer.rect(1700, 1300, 500, 500)
    this.fogLayer.fill({ color: fogColor, alpha: 0.5 })

    // Edge strips (lighter)
    this.fogLayer.rect(-400, -100, 200, 1500)
    this.fogLayer.fill({ color: fogColor, alpha: 0.25 })

    this.fogLayer.rect(1800, -100, 200, 1500)
    this.fogLayer.fill({ color: fogColor, alpha: 0.25 })

    this.fogLayer.rect(-100, -400, 2000, 150)
    this.fogLayer.fill({ color: fogColor, alpha: 0.25 })

    this.fogLayer.rect(-100, 1400, 2000, 200)
    this.fogLayer.fill({ color: fogColor, alpha: 0.25 })
  }

  private drawConnections() {
    this.connectionLines.clear()
    this.connectionAnimPhase += 0.02

    // Draw lines from deployments to their pods with animated data flow
    for (const [, deploySprite] of this.deploymentSprites) {
      const deploy = deploySprite.data
      const deployX = deploySprite.container.x
      const deployY = deploySprite.container.y

      // Find pods that belong to this deployment
      for (const [, podSprite] of this.podSprites) {
        const pod = podSprite.data

        // Check if pod belongs to this deployment
        if (
          pod.namespace === deploy.namespace &&
          pod.labels &&
          (pod.labels['app'] === deploy.name ||
            pod.labels['app.kubernetes.io/name'] === deploy.name ||
            pod.name.startsWith(deploy.name + '-'))
        ) {
          const podX = podSprite.container.x
          const podY = podSprite.container.y

          // Draw the base connection line (subtle)
          const startX = deployX + 30
          const startY = deployY
          const endX = podX
          const endY = podY - 20
          const midX = (startX + endX) / 2
          const midY = Math.min(startY, endY) - 30

          this.connectionLines.moveTo(startX, startY)
          this.connectionLines.quadraticCurveTo(midX, midY, endX, endY)
          this.connectionLines.stroke({
            color: 0x00ccff,
            width: 1,
            alpha: 0.12,
          })

          // Animated data flow particles along the line
          const cpuActivity = Math.min(1, (pod.cpuUsage || 0) / 200) // Activity based on CPU
          const numParticles = Math.max(1, Math.floor(cpuActivity * 3) + 1)

          for (let i = 0; i < numParticles; i++) {
            // Calculate position along the bezier curve
            const t = ((this.connectionAnimPhase * (1 + cpuActivity) + i / numParticles) % 1)
            const invT = 1 - t

            // Quadratic bezier formula
            const px = invT * invT * startX + 2 * invT * t * midX + t * t * endX
            const py = invT * invT * startY + 2 * invT * t * midY + t * t * endY

            // Draw glowing particle
            const particleSize = 3 + cpuActivity * 2
            const alpha = 0.4 + cpuActivity * 0.4

            // Outer glow
            this.connectionLines.circle(px, py, particleSize + 2)
            this.connectionLines.fill({ color: 0x00ffff, alpha: alpha * 0.3 })

            // Inner bright core
            this.connectionLines.circle(px, py, particleSize)
            this.connectionLines.fill({ color: 0x00ffff, alpha })
          }
        }
      }
    }
  }

  destroy() {
    this.particles.destroy()
    this.minimap.destroy()
    this.app.destroy(true)
  }
}
