import { Container, Graphics, Text } from 'pixi.js'
import type { ServiceState } from '../../state/store'

const TYPE_COLORS: Record<string, number> = {
  ClusterIP: 0x00aaff,
  NodePort: 0x00ff88,
  LoadBalancer: 0xffaa00,
}

export class ServiceSprite {
  container: Container
  data: ServiceState

  private tower: Graphics
  private beams: Graphics
  private nameText: Text
  private portText: Text
  private selectionRing: Graphics
  private isSelected = false
  private animPhase = Math.random() * Math.PI * 2

  constructor(service: ServiceState) {
    this.data = service
    this.container = new Container()
    this.container.alpha = 0

    // Selection ring
    this.selectionRing = new Graphics()
    this.selectionRing.visible = false
    this.container.addChild(this.selectionRing)

    // Connection beams (animated)
    this.beams = new Graphics()
    this.container.addChild(this.beams)

    // Relay tower shape
    this.tower = new Graphics()
    this.container.addChild(this.tower)

    this.drawService()

    // Name label
    this.nameText = new Text({
      text: this.truncateName(service.name),
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 9,
        fill: 0xffffff,
        fontWeight: '500',
      },
    })
    this.nameText.anchor.set(0.5, 0)
    this.nameText.y = 28
    this.container.addChild(this.nameText)

    // Port info
    const portInfo = service.ports.map((p) => `${p.port}`).join(', ')
    this.portText = new Text({
      text: portInfo,
      style: {
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: 8,
        fill: 0x888888,
      },
    })
    this.portText.anchor.set(0.5, 0)
    this.portText.y = 40
    this.container.addChild(this.portText)

    // Interactive
    this.container.eventMode = 'static'
    this.container.cursor = 'pointer'
    this.container.hitArea = {
      contains: (x: number, y: number) => x * x + y * y <= 20 * 20,
    }

    // Fade in
    this.playSpawnAnimation()
  }

  private truncateName(name: string): string {
    return name.length > 16 ? name.slice(0, 15) + '…' : name
  }

  private drawService() {
    const color = TYPE_COLORS[this.data.type] || 0x888888

    this.tower.clear()

    // Draw a relay tower / antenna shape
    // Base
    this.tower.rect(-12, 8, 24, 6)
    this.tower.fill({ color: 0x222233 })
    this.tower.stroke({ color, width: 1 })

    // Tower body - tapered
    this.tower.moveTo(-8, 8)
    this.tower.lineTo(-4, -12)
    this.tower.lineTo(4, -12)
    this.tower.lineTo(8, 8)
    this.tower.closePath()
    this.tower.fill({ color: 0x0d1117 })
    this.tower.stroke({ color, width: 2 })

    // Antenna top
    this.tower.circle(0, -18, 6)
    this.tower.fill({ color: 0x0d1117 })
    this.tower.stroke({ color, width: 2 })

    // Inner core
    this.tower.circle(0, -18, 3)
    this.tower.fill({ color, alpha: 0.8 })

    // Signal rings (animated in tick)
    this.drawBeams()

    // Type indicator badge
    const badgeColor = color
    this.tower.roundRect(-14, -35, 28, 12, 2)
    this.tower.fill({ color: 0x000000, alpha: 0.7 })
    this.tower.stroke({ color: badgeColor, width: 1, alpha: 0.5 })
  }

  private drawBeams() {
    this.beams.clear()
    const color = TYPE_COLORS[this.data.type] || 0x888888

    // Draw pulsing signal rings
    const ringAlpha = 0.3 + Math.sin(this.animPhase) * 0.2
    const ringScale = 1 + Math.sin(this.animPhase * 0.5) * 0.1

    this.beams.circle(0, -18, 10 * ringScale)
    this.beams.stroke({ color, width: 1, alpha: ringAlpha * 0.5 })

    this.beams.circle(0, -18, 16 * ringScale)
    this.beams.stroke({ color, width: 1, alpha: ringAlpha * 0.3 })
  }

  private drawSelectionRing() {
    this.selectionRing.clear()

    if (!this.isSelected) {
      this.selectionRing.visible = false
      return
    }

    this.selectionRing.visible = true

    // SC2 style selection ellipse
    const radiusX = 20
    const radiusY = 10

    this.selectionRing.ellipse(0, 10, radiusX + 3, radiusY + 2)
    this.selectionRing.fill({ color: 0x00ff00, alpha: 0.15 })

    this.selectionRing.ellipse(0, 10, radiusX, radiusY)
    this.selectionRing.stroke({ color: 0x00ff00, width: 2 })
  }

  setSelected(selected: boolean) {
    this.isSelected = selected
    this.drawSelectionRing()
    this.container.scale.set(selected ? 1.1 : 1)
  }

  setPosition(x: number, y: number) {
    this.container.x = x
    this.container.y = y
  }

  tick() {
    this.animPhase += 0.03
    this.drawBeams()

    if (this.isSelected) {
      const ringPulse = 1 + Math.sin(this.animPhase * 2) * 0.08
      this.selectionRing.scale.set(ringPulse)
    }
  }

  update(service: ServiceState) {
    this.data = service
    this.drawService()
    this.nameText.text = this.truncateName(service.name)
    const portInfo = service.ports.map((p) => `${p.port}`).join(', ')
    this.portText.text = portInfo
  }

  playSpawnAnimation() {
    this.container.alpha = 0
    this.container.scale.set(0.3)

    const animate = () => {
      this.container.alpha += 0.1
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

  destroy() {
    this.container.destroy({ children: true })
  }
}
