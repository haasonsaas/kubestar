import { Container, Graphics, Text } from 'pixi.js'
import type { PodState } from '../../state/store'

const PHASE_COLORS: Record<string, number> = {
  Running: 0x00ffaa,
  Pending: 0xffd000,
  Succeeded: 0x00aaff,
  Failed: 0xff3366,
  Unknown: 0x666688,
}

const PHASE_GLOW: Record<string, number> = {
  Running: 0x00ff88,
  Pending: 0xffaa00,
  Succeeded: 0x0088ff,
  Failed: 0xff0044,
  Unknown: 0x444466,
}

export class PodSprite {
  container: Container
  data: PodState

  private outerGlow: Graphics
  private innerGlow: Graphics
  private bg: Graphics
  private core: Graphics
  private healthBar: Graphics
  private resourceRing: Graphics
  private activityParticles: Graphics
  private selectionRing: Graphics
  private nameText: Text
  private isSelected = false
  private animPhase = Math.random() * Math.PI * 2
  private activityPhase = Math.random() * Math.PI * 2

  private targetX = 0
  private targetY = 0
  private readonly LERP_SPEED = 0.12

  constructor(pod: PodState) {
    this.data = pod
    this.container = new Container()
    this.container.alpha = 0

    // Outer glow layer (pulsing)
    this.outerGlow = new Graphics()
    this.container.addChild(this.outerGlow)

    // Inner glow layer
    this.innerGlow = new Graphics()
    this.container.addChild(this.innerGlow)

    // Selection ring (drawn behind the pod)
    this.selectionRing = new Graphics()
    this.selectionRing.visible = false
    this.container.addChild(this.selectionRing)

    // Pod body (hexagonal)
    this.bg = new Graphics()
    this.container.addChild(this.bg)

    // Core indicator
    this.core = new Graphics()
    this.container.addChild(this.core)

    // Health bar
    this.healthBar = new Graphics()
    this.container.addChild(this.healthBar)

    // Resource usage ring (CPU/Memory arc)
    this.resourceRing = new Graphics()
    this.container.addChild(this.resourceRing)

    // Activity particles (orbiting dots for busy pods)
    this.activityParticles = new Graphics()
    this.container.addChild(this.activityParticles)

    this.drawPod()

    // Name on hover - better positioned
    this.nameText = new Text({
      text: this.truncateName(pod.name),
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 10,
        fill: 0xffffff,
        fontWeight: '500',
      },
    })
    this.nameText.anchor.set(0.5, 0)
    this.nameText.y = 22
    this.nameText.visible = false
    this.container.addChild(this.nameText)

    // Interactive - with larger hit area for easier clicking
    this.container.eventMode = 'static'
    this.container.cursor = 'pointer'
    this.container.hitArea = {
      contains: (x: number, y: number) => {
        return x * x + y * y <= 24 * 24 // Circular hit area radius 24
      },
    }

    this.container.on('pointerover', () => {
      this.nameText.visible = true
      if (!this.isSelected) {
        this.container.scale.set(1.15)
      }
    })

    this.container.on('pointerout', () => {
      this.nameText.visible = false
      if (!this.isSelected) {
        this.container.scale.set(1)
      }
    })
  }

  private truncateName(name: string): string {
    // Extract meaningful part of pod name
    const parts = name.split('-')
    if (parts.length >= 3) {
      // Skip random suffix, keep deployment name + replica
      return parts.slice(0, -1).join('-').slice(0, 20)
    }
    return name.slice(0, 20)
  }

  private drawHexagon(g: Graphics, size: number) {
    const points: number[] = []
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2
      points.push(Math.cos(angle) * size)
      points.push(Math.sin(angle) * size)
    }
    g.poly(points)
  }

  private drawPod() {
    const color = PHASE_COLORS[this.data.phase] || 0x666688
    const glowColor = PHASE_GLOW[this.data.phase] || 0x444466
    const size = 16 // Increased from 10

    // Outer glow (animated via tick())
    this.outerGlow.clear()
    if (this.data.ready) {
      this.drawHexagon(this.outerGlow, size + 8)
      this.outerGlow.fill({ color: glowColor, alpha: 0.15 })
    }

    // Inner glow
    this.innerGlow.clear()
    this.drawHexagon(this.innerGlow, size + 4)
    this.innerGlow.fill({ color: glowColor, alpha: 0.25 })

    // Main body - hexagonal shape
    this.bg.clear()
    this.drawHexagon(this.bg, size)
    this.bg.fill({ color: 0x0d1117 })
    this.bg.stroke({ color, width: 2.5, alpha: 1 })

    // Inner hexagon detail
    this.drawHexagon(this.bg, size * 0.6)
    this.bg.stroke({ color, width: 1, alpha: 0.4 })

    // Core - pulsing center dot
    this.core.clear()
    this.core.circle(0, 0, 4)
    this.core.fill({ color, alpha: 0.9 })
    this.core.circle(0, 0, 2)
    this.core.fill({ color: 0xffffff, alpha: 0.8 })

    this.drawHealthBar()
    this.drawResourceRing()
  }

  private drawResourceRing() {
    this.resourceRing.clear()

    const cpuUsage = this.data.cpuUsage || 0
    const memUsage = this.data.memUsage || 0

    // Only draw if we have metrics
    if (cpuUsage === 0 && memUsage === 0) return

    const radius = 20
    const startAngle = -Math.PI / 2 // Start at top

    // CPU arc (cyan, left side)
    const cpuPercent = Math.min(1, cpuUsage / 1000) // Cap at 1000m (1 core)
    if (cpuPercent > 0.01) {
      const cpuEndAngle = startAngle - cpuPercent * Math.PI // Goes left
      this.resourceRing.arc(0, 0, radius, cpuEndAngle, startAngle)
      this.resourceRing.stroke({ color: 0x00ffff, width: 3, alpha: 0.8 })
    }

    // Memory arc (magenta, right side)
    const memPercent = Math.min(1, memUsage / (512 * 1024 * 1024)) // Cap at 512MB
    if (memPercent > 0.01) {
      const memEndAngle = startAngle + memPercent * Math.PI // Goes right
      this.resourceRing.arc(0, 0, radius, startAngle, memEndAngle)
      this.resourceRing.stroke({ color: 0xff00ff, width: 3, alpha: 0.8 })
    }
  }

  private drawHealthBar() {
    this.healthBar.clear()

    // SC2-style health bar - always visible when selected or not ready
    const width = 32
    const height = 4
    const y = -26

    // Background bar
    this.healthBar.roundRect(-width / 2, y, width, height, 2)
    this.healthBar.fill({ color: 0x000000, alpha: 0.7 })
    this.healthBar.stroke({ color: 0x333333, width: 1 })

    // Health fill based on ready state
    const healthPercent = this.data.ready ? 1 : 0.3
    const healthWidth = width * healthPercent

    // Green when ready, red when not
    const healthColor = this.data.ready ? 0x00ff00 : 0xff3333
    this.healthBar.roundRect(-width / 2 + 1, y + 1, healthWidth - 2, height - 2, 1)
    this.healthBar.fill({ color: healthColor })

    // Show phase indicator for non-running pods
    if (this.data.phase !== 'Running') {
      const phaseColor = this.data.phase === 'Pending' ? 0xffaa00 : 0xff3333
      this.healthBar.roundRect(-width / 2 + 1, y + 1, healthWidth - 2, height - 2, 1)
      this.healthBar.fill({ color: phaseColor })
    }
  }

  private drawSelectionRing() {
    this.selectionRing.clear()

    if (!this.isSelected) {
      this.selectionRing.visible = false
      return
    }

    this.selectionRing.visible = true

    // Authentic SC2 selection circle - ellipse on "ground plane"
    // The classic green circle that appears under selected units
    const radiusX = 22
    const radiusY = 12 // Flattened for 3D perspective effect

    // Outer glow
    this.selectionRing.ellipse(0, 8, radiusX + 3, radiusY + 2)
    this.selectionRing.fill({ color: 0x00ff00, alpha: 0.15 })

    // Main selection circle - bright green like SC2
    this.selectionRing.ellipse(0, 8, radiusX, radiusY)
    this.selectionRing.stroke({ color: 0x00ff00, width: 2 })

    // Inner fill for visibility
    this.selectionRing.ellipse(0, 8, radiusX - 2, radiusY - 1)
    this.selectionRing.fill({ color: 0x00ff00, alpha: 0.08 })
  }

  setSelected(selected: boolean) {
    this.isSelected = selected
    this.drawSelectionRing()
    this.container.scale.set(selected ? 1.1 : 1)
  }

  setTargetPosition(x: number, y: number) {
    this.targetX = x
    this.targetY = y

    if (this.container.x === 0 && this.container.y === 0) {
      this.container.x = x
      this.container.y = y
    }
  }

  tick() {
    // Smooth interpolation
    this.container.x += (this.targetX - this.container.x) * this.LERP_SPEED
    this.container.y += (this.targetY - this.container.y) * this.LERP_SPEED

    // CPU-based pulse speed: higher CPU = faster pulse
    // cpuUsage is in millicores, so 100m = 0.1 cores
    const cpuPercent = Math.min(1, (this.data.cpuUsage || 0) / 500) // Cap at 500m for max effect
    const basePulseSpeed = 0.03
    const pulseSpeed = basePulseSpeed + cpuPercent * 0.12 // Up to 4x faster when busy

    // Animate outer glow pulse
    this.animPhase += pulseSpeed
    const pulse = 0.5 + Math.sin(this.animPhase) * 0.5
    this.outerGlow.alpha = pulse * (0.3 + cpuPercent * 0.7) // Brighter when busy

    // Core pulse - faster and bigger when busy
    const corePulse = 0.7 + Math.sin(this.animPhase * 1.5) * (0.3 + cpuPercent * 0.3)
    this.core.scale.set(corePulse)
    this.core.alpha = 0.8 + cpuPercent * 0.2

    // Activity particles for busy pods (orbit around the pod)
    this.activityPhase += pulseSpeed * 2
    this.drawActivityParticles(cpuPercent)

    // Selection ring pulse
    if (this.isSelected) {
      const ringPulse = 1 + Math.sin(this.animPhase * 2) * 0.08
      this.selectionRing.scale.set(ringPulse)
    }
  }

  private drawActivityParticles(cpuPercent: number) {
    this.activityParticles.clear()

    // Only show particles if CPU > 5%
    if (cpuPercent < 0.05) return

    const color = PHASE_COLORS[this.data.phase] || 0x00ffaa
    const numParticles = Math.floor(cpuPercent * 5) + 1 // 1-6 particles
    const orbitRadius = 22

    for (let i = 0; i < numParticles; i++) {
      const angle = this.activityPhase + (i * Math.PI * 2) / numParticles
      const x = Math.cos(angle) * orbitRadius
      const y = Math.sin(angle) * orbitRadius * 0.5 // Flatten for perspective
      const particleSize = 2 + cpuPercent * 2

      // Particle with trail effect
      this.activityParticles.circle(x, y, particleSize)
      this.activityParticles.fill({ color, alpha: 0.8 })

      // Trail
      const trailAngle = angle - 0.3
      const trailX = Math.cos(trailAngle) * orbitRadius
      const trailY = Math.sin(trailAngle) * orbitRadius * 0.5
      this.activityParticles.circle(trailX, trailY, particleSize * 0.6)
      this.activityParticles.fill({ color, alpha: 0.3 })
    }
  }

  update(pod: PodState) {
    this.data = pod
    this.drawPod()
    this.nameText.text = this.truncateName(pod.name)
  }

  playSpawnAnimation() {
    this.container.alpha = 0
    this.container.scale.set(0.3)

    const animate = () => {
      this.container.alpha += 0.12
      const targetScale = 1
      this.container.scale.x += (targetScale - this.container.scale.x) * 0.15
      this.container.scale.y += (targetScale - this.container.scale.y) * 0.15

      if (this.container.alpha < 1) {
        requestAnimationFrame(animate)
      } else {
        this.container.alpha = 1
        this.container.scale.set(1)
      }
    }
    animate()
  }

  playDeathAnimation(onComplete: () => void) {
    const animate = () => {
      this.container.alpha -= 0.08
      this.container.scale.x *= 0.95
      this.container.scale.y *= 0.95

      if (this.container.alpha > 0) {
        requestAnimationFrame(animate)
      } else {
        onComplete()
      }
    }

    this.bg.tint = 0xff0044
    this.outerGlow.tint = 0xff0044
    setTimeout(animate, 80)
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}
