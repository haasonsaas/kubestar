import { Container, Graphics, Text } from 'pixi.js'
import type { NodeState } from '../../state/store'

export class NodeSprite {
  container: Container
  data: NodeState

  private outerRings: Graphics
  private radarSweep: Graphics
  private bg: Graphics
  private innerRing: Graphics
  private core: Graphics
  private healthBar: Graphics
  private nameText: Text
  private statsText: Text
  private podCountText: Text

  private radarAngle = 0

  constructor(node: NodeState) {
    this.data = node
    this.container = new Container()

    // Outer pulsing rings
    this.outerRings = new Graphics()
    this.container.addChild(this.outerRings)

    // Radar sweep effect
    this.radarSweep = new Graphics()
    this.container.addChild(this.radarSweep)

    // Main base platform
    this.bg = new Graphics()
    this.container.addChild(this.bg)

    // Inner ring detail
    this.innerRing = new Graphics()
    this.container.addChild(this.innerRing)

    // Center core
    this.core = new Graphics()
    this.container.addChild(this.core)

    // Health bar
    this.healthBar = new Graphics()
    this.container.addChild(this.healthBar)

    this.drawBase()

    // Node name - prominent display
    this.nameText = new Text({
      text: node.name,
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 14,
        fill: 0x00ffaa,
        fontWeight: 'bold',
        letterSpacing: 1,
      },
    })
    this.nameText.anchor.set(0.5, 0)
    this.nameText.y = -110
    this.container.addChild(this.nameText)

    // Stats text
    this.statsText = new Text({
      text: '',
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 11,
        fill: 0x6688aa,
      },
    })
    this.statsText.anchor.set(0.5, 0)
    this.statsText.y = -92
    this.container.addChild(this.statsText)

    // Pod count - large central display
    this.podCountText = new Text({
      text: '0',
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 28,
        fill: 0x00ffaa,
        fontWeight: 'bold',
      },
    })
    this.podCountText.anchor.set(0.5)
    this.podCountText.y = 0
    this.container.addChild(this.podCountText)

    // Make interactive
    this.container.eventMode = 'static'
    this.container.cursor = 'pointer'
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

  private drawBase() {
    const ready = this.data.ready
    const primaryColor = ready ? 0x00ffaa : 0xff3366
    const secondaryColor = ready ? 0x00aa77 : 0xaa2244

    // Outer rings (multiple expanding rings)
    this.outerRings.clear()

    // Outermost glow ring
    this.drawHexagon(this.outerRings, 95)
    this.outerRings.stroke({ color: primaryColor, width: 1, alpha: 0.15 })

    // Second ring
    this.drawHexagon(this.outerRings, 85)
    this.outerRings.stroke({ color: primaryColor, width: 1.5, alpha: 0.25 })

    // Third ring with fill
    this.drawHexagon(this.outerRings, 75)
    this.outerRings.fill({ color: primaryColor, alpha: 0.05 })
    this.outerRings.stroke({ color: primaryColor, width: 2, alpha: 0.4 })

    // Main platform - large hexagonal base
    this.bg.clear()
    this.drawHexagon(this.bg, 65)
    this.bg.fill({ color: 0x0a0f14 })
    this.bg.stroke({ color: primaryColor, width: 3 })

    // Inner details
    this.innerRing.clear()

    // Hexagonal grid pattern
    this.drawHexagon(this.innerRing, 50)
    this.innerRing.stroke({ color: secondaryColor, width: 1.5, alpha: 0.6 })

    this.drawHexagon(this.innerRing, 35)
    this.innerRing.stroke({ color: secondaryColor, width: 1, alpha: 0.4 })

    // Radial lines from center
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI / 3) * i - Math.PI / 2
      const x1 = Math.cos(angle) * 20
      const y1 = Math.sin(angle) * 20
      const x2 = Math.cos(angle) * 50
      const y2 = Math.sin(angle) * 50
      this.innerRing.moveTo(x1, y1)
      this.innerRing.lineTo(x2, y2)
    }
    this.innerRing.stroke({ color: secondaryColor, width: 1, alpha: 0.3 })

    // Center core
    this.core.clear()
    this.core.circle(0, 0, 18)
    this.core.fill({ color: 0x0d1117 })
    this.core.stroke({ color: primaryColor, width: 2 })

    // Inner core glow
    this.core.circle(0, 0, 12)
    this.core.fill({ color: primaryColor, alpha: 0.2 })

    this.drawHealthBar()
    this.drawRadarSweep()
  }

  private drawRadarSweep() {
    this.radarSweep.clear()

    const primaryColor = this.data.ready ? 0x00ffaa : 0xff3366

    // Radar sweep arc (gradient effect via multiple arcs)
    const sweepLength = Math.PI / 3 // 60 degrees

    for (let i = 0; i < 10; i++) {
      const alpha = (10 - i) / 40 // Fade out
      const startAngle = this.radarAngle - sweepLength * (i / 10)
      const endAngle = this.radarAngle - sweepLength * ((i + 1) / 10)

      this.radarSweep.moveTo(0, 0)
      this.radarSweep.arc(0, 0, 60, startAngle, endAngle, true)
      this.radarSweep.lineTo(0, 0)
      this.radarSweep.fill({ color: primaryColor, alpha })
    }

    // Sweep line
    const x = Math.cos(this.radarAngle) * 60
    const y = Math.sin(this.radarAngle) * 60
    this.radarSweep.moveTo(0, 0)
    this.radarSweep.lineTo(x, y)
    this.radarSweep.stroke({ color: primaryColor, width: 2, alpha: 0.8 })
  }

  private drawHealthBar() {
    this.healthBar.clear()

    const width = 120
    const height = 6
    const x = -width / 2
    const y = -130

    // Background
    this.healthBar.roundRect(x, y, width, height, 3)
    this.healthBar.fill({ color: 0x1a1a2e })
    this.healthBar.stroke({ color: 0x333344, width: 1 })

    // Health based on allocatable vs capacity
    const cpuPercent = this.data.cpuAllocatable / Math.max(this.data.cpuCapacity, 1)
    const healthWidth = width * Math.min(cpuPercent, 1)

    const color = cpuPercent > 0.5 ? 0x00ffaa : cpuPercent > 0.2 ? 0xffd000 : 0xff3366

    this.healthBar.roundRect(x, y, healthWidth, height, 3)
    this.healthBar.fill({ color })
  }

  setPosition(x: number, y: number) {
    this.container.x = x
    this.container.y = y
  }

  tick() {
    // Animate radar sweep
    this.radarAngle += 0.02
    if (this.radarAngle > Math.PI * 2) {
      this.radarAngle -= Math.PI * 2
    }
    this.drawRadarSweep()

    // Pulse outer rings
    const pulse = 0.9 + Math.sin(Date.now() / 500) * 0.1
    this.outerRings.alpha = pulse
  }

  update(node: NodeState) {
    this.data = node
    this.drawBase()
    this.nameText.text = node.name
    this.statsText.text = `CPU: ${Math.round(node.cpuAllocatable / 1000)}/${Math.round(node.cpuCapacity / 1000)} cores`
    this.podCountText.text = String(node.podCount || 0)
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}
