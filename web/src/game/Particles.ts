import { Container, Graphics } from 'pixi.js'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: number
  alpha: number
  type?: 'normal' | 'ambient' | 'energy' | 'trail'
}

export class ParticleSystem {
  private container: Container
  private particles: Particle[] = []
  private graphics: Graphics
  private ambientTimer = 0
  private worldWidth = 2000
  private worldHeight = 1500

  constructor(parent: Container) {
    this.container = new Container()
    this.container.zIndex = 500
    parent.addChild(this.container)

    this.graphics = new Graphics()
    this.container.addChild(this.graphics)

    // Spawn initial ambient particles
    this.initAmbientParticles()
  }

  private initAmbientParticles() {
    // Spawn floating ambient particles across the world
    for (let i = 0; i < 80; i++) {
      this.spawnAmbientParticle()
    }
  }

  private spawnAmbientParticle() {
    const x = Math.random() * this.worldWidth - 200
    const y = Math.random() * this.worldHeight - 200

    this.particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 0.3,
      vy: (Math.random() - 0.5) * 0.3 - 0.1, // Slight upward drift
      life: 200 + Math.random() * 300,
      maxLife: 500,
      size: 1 + Math.random() * 2,
      color: Math.random() > 0.7 ? 0x00ffaa : 0x0088ff,
      alpha: 0.2 + Math.random() * 0.3,
      type: 'ambient',
    })
  }

  // Spawn effect - green particles rising
  emitSpawn(x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12
      const speed = 1 + Math.random() * 2

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1, // Bias upward
        life: 30,
        maxLife: 30,
        size: 2 + Math.random() * 2,
        color: 0x00ff88,
        alpha: 1,
      })
    }
  }

  // Death effect - red particles exploding
  emitDeath(x: number, y: number) {
    for (let i = 0; i < 20; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 2 + Math.random() * 4

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 20 + Math.random() * 20,
        maxLife: 40,
        size: 1 + Math.random() * 3,
        color: Math.random() > 0.5 ? 0xff4444 : 0xff8800,
        alpha: 1,
      })
    }
  }

  // Scale up effect - blue rings
  emitScaleUp(x: number, y: number) {
    // Central burst
    for (let i = 0; i < 8; i++) {
      const angle = (Math.PI * 2 * i) / 8
      const speed = 3

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 25,
        maxLife: 25,
        size: 3,
        color: 0x00aaff,
        alpha: 1,
      })
    }
  }

  // Alert effect - pulsing ring
  emitAlert(x: number, y: number) {
    for (let i = 0; i < 16; i++) {
      const angle = (Math.PI * 2 * i) / 16
      const speed = 2

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 40,
        maxLife: 40,
        size: 2,
        color: 0xff0000,
        alpha: 1,
      })
    }
  }

  // Continuous sparkle effect for selected units
  emitSelectionSparkle(x: number, y: number) {
    if (Math.random() > 0.3) return // Only emit occasionally

    const angle = Math.random() * Math.PI * 2
    const dist = 10 + Math.random() * 5

    this.particles.push({
      x: x + Math.cos(angle) * dist,
      y: y + Math.sin(angle) * dist,
      vx: 0,
      vy: -0.5,
      life: 15,
      maxLife: 15,
      size: 1.5,
      color: 0xffff00,
      alpha: 1,
    })
  }

  // Energy burst for metric spikes / activity
  emitEnergyBurst(x: number, y: number, intensity: number = 0.5) {
    const color = intensity > 0.7 ? 0x00ffff : 0x00ff88
    const count = Math.floor(6 + intensity * 10)

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3
      const speed = 2 + intensity * 4

      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 20 + Math.random() * 15,
        maxLife: 35,
        size: 2 + intensity * 2,
        color,
        alpha: 1,
        type: 'energy',
      })
    }
  }

  // Data flow trail between two points
  emitDataTrail(fromX: number, fromY: number, toX: number, toY: number) {
    const dx = toX - fromX
    const dy = toY - fromY
    const dist = Math.sqrt(dx * dx + dy * dy)
    const count = Math.floor(dist / 30)

    for (let i = 0; i < count; i++) {
      const t = i / count
      const x = fromX + dx * t + (Math.random() - 0.5) * 10
      const y = fromY + dy * t + (Math.random() - 0.5) * 10

      this.particles.push({
        x,
        y,
        vx: (dx / dist) * 0.5 + (Math.random() - 0.5) * 0.3,
        vy: (dy / dist) * 0.5 + (Math.random() - 0.5) * 0.3,
        life: 30 + Math.random() * 20,
        maxLife: 50,
        size: 1.5 + Math.random(),
        color: 0x00aaff,
        alpha: 0.7,
        type: 'trail',
      })
    }
  }

  // Ripple effect for interactions
  emitRipple(x: number, y: number) {
    for (let ring = 0; ring < 3; ring++) {
      const delay = ring * 8
      setTimeout(() => {
        for (let i = 0; i < 12; i++) {
          const angle = (Math.PI * 2 * i) / 12
          const speed = 1.5 + ring * 0.5

          this.particles.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 25,
            maxLife: 25,
            size: 1.5,
            color: 0x4488ff,
            alpha: 0.8 - ring * 0.2,
            type: 'energy',
          })
        }
      }, delay * 16)
    }
  }

  // Scanning line effect (horizontal sweep)
  emitScanLine(y: number, width: number, startX: number) {
    for (let i = 0; i < 20; i++) {
      const x = startX + Math.random() * width

      this.particles.push({
        x,
        y: y + (Math.random() - 0.5) * 4,
        vx: 0,
        vy: (Math.random() - 0.5) * 0.5,
        life: 15 + Math.random() * 10,
        maxLife: 25,
        size: 1 + Math.random() * 1.5,
        color: 0x00ff88,
        alpha: 0.6,
        type: 'trail',
      })
    }
  }

  update() {
    // Spawn new ambient particles periodically
    this.ambientTimer++
    if (this.ambientTimer > 30) {
      this.ambientTimer = 0
      // Keep around 80 ambient particles
      const ambientCount = this.particles.filter((p) => p.type === 'ambient').length
      if (ambientCount < 80) {
        this.spawnAmbientParticle()
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]

      p.x += p.vx
      p.y += p.vy

      if (p.type === 'ambient') {
        // Ambient particles float gently, no gravity
        p.vx += (Math.random() - 0.5) * 0.02 // Slight drift
        p.vy += (Math.random() - 0.5) * 0.02
        p.vx *= 0.99
        p.vy *= 0.99
        // Pulse alpha
        p.alpha = (0.15 + Math.sin(p.life * 0.05) * 0.1) * (p.life / p.maxLife)
      } else if (p.type === 'energy') {
        // Energy particles move fast with slight homing
        p.vx *= 0.95
        p.vy *= 0.95
        p.alpha = p.life / p.maxLife
      } else if (p.type === 'trail') {
        // Trail particles fade quickly
        p.vx *= 0.9
        p.vy *= 0.9
        p.alpha = (p.life / p.maxLife) * 0.6
      } else {
        // Normal particles with gravity
        p.vy += 0.05
        p.vx *= 0.98
        p.vy *= 0.98
        p.alpha = p.life / p.maxLife
      }

      p.life--

      if (p.life <= 0) {
        this.particles.splice(i, 1)
      }
    }

    // Render
    this.render()
  }

  private render() {
    this.graphics.clear()

    for (const p of this.particles) {
      if (p.type === 'energy') {
        // Glowing energy particles with outer halo
        this.graphics.circle(p.x, p.y, p.size + 3)
        this.graphics.fill({ color: p.color, alpha: p.alpha * 0.2 })
        this.graphics.circle(p.x, p.y, p.size + 1)
        this.graphics.fill({ color: p.color, alpha: p.alpha * 0.5 })
        this.graphics.circle(p.x, p.y, p.size)
        this.graphics.fill({ color: 0xffffff, alpha: p.alpha * 0.9 })
      } else if (p.type === 'ambient') {
        // Soft ambient particles with subtle glow
        this.graphics.circle(p.x, p.y, p.size + 2)
        this.graphics.fill({ color: p.color, alpha: p.alpha * 0.3 })
        this.graphics.circle(p.x, p.y, p.size)
        this.graphics.fill({ color: p.color, alpha: p.alpha })
      } else if (p.type === 'trail') {
        // Trail particles with elongated look
        this.graphics.circle(p.x, p.y, p.size)
        this.graphics.fill({ color: p.color, alpha: p.alpha })
        this.graphics.circle(p.x - p.vx * 2, p.y - p.vy * 2, p.size * 0.7)
        this.graphics.fill({ color: p.color, alpha: p.alpha * 0.5 })
      } else {
        // Normal particles
        this.graphics.circle(p.x, p.y, p.size)
        this.graphics.fill({ color: p.color, alpha: p.alpha })
      }
    }
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}

// Floating damage numbers / status text
export class FloatingText {
  private container: Container
  private texts: Array<{
    x: number
    y: number
    text: string
    color: number
    life: number
    vy: number
  }> = []

  constructor(parent: Container) {
    this.container = new Container()
    this.container.zIndex = 600
    parent.addChild(this.container)
  }

  spawn(x: number, y: number, text: string, color: number) {
    this.texts.push({
      x,
      y,
      text,
      color,
      life: 60,
      vy: -1,
    })
  }

  update() {
    // Would need PIXI text objects for actual rendering
    // This is a placeholder for the concept
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]
      t.y += t.vy
      t.life--

      if (t.life <= 0) {
        this.texts.splice(i, 1)
      }
    }
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}
