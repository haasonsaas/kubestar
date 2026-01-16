import { Container, Graphics, Text } from 'pixi.js'
import type { DeploymentState } from '../../state/store'

export class DeploymentSprite {
  container: Container
  data: DeploymentState

  private outerGlow: Graphics
  private bg: Graphics
  private innerDetail: Graphics
  private progressBar: Graphics
  private selectionBorder: Graphics
  private nameText: Text
  private countText: Text
  private statusText: Text
  private isSelected = false
  private animPhase = Math.random() * Math.PI * 2

  constructor(deploy: DeploymentState) {
    this.data = deploy
    this.container = new Container()

    // Outer glow
    this.outerGlow = new Graphics()
    this.container.addChild(this.outerGlow)

    // Selection border (behind building)
    this.selectionBorder = new Graphics()
    this.selectionBorder.visible = false
    this.container.addChild(this.selectionBorder)

    // Building background
    this.bg = new Graphics()
    this.container.addChild(this.bg)

    // Inner details
    this.innerDetail = new Graphics()
    this.container.addChild(this.innerDetail)

    // Production progress bar
    this.progressBar = new Graphics()
    this.container.addChild(this.progressBar)

    this.drawBuilding()

    // Replica count - large and prominent
    this.countText = new Text({
      text: `${deploy.readyReplicas}/${deploy.replicas}`,
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 16,
        fontWeight: 'bold',
        fill: 0x00ffaa,
      },
    })
    this.countText.anchor.set(0.5)
    this.countText.y = -5
    this.container.addChild(this.countText)

    // Name - below the building
    this.nameText = new Text({
      text: this.truncateName(deploy.name),
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 11,
        fill: 0xaabbcc,
        fontWeight: '500',
      },
    })
    this.nameText.anchor.set(0.5, 0)
    this.nameText.y = 38
    this.container.addChild(this.nameText)

    // Status indicator
    this.statusText = new Text({
      text: '',
      style: {
        fontFamily: '"JetBrains Mono", "Fira Code", Consolas, monospace',
        fontSize: 9,
        fill: 0x6688aa,
      },
    })
    this.statusText.anchor.set(0.5, 0)
    this.statusText.y = 52
    this.container.addChild(this.statusText)

    // Interactive
    this.container.eventMode = 'static'
    this.container.cursor = 'pointer'

    this.container.on('pointerover', () => {
      if (!this.isSelected) {
        this.container.scale.set(1.08)
      }
    })

    this.container.on('pointerout', () => {
      if (!this.isSelected) {
        this.container.scale.set(1)
      }
    })
  }

  private truncateName(name: string): string {
    return name.length > 14 ? name.slice(0, 13) + '...' : name
  }

  private drawBuilding() {
    const width = 70  // Increased from 50
    const height = 55 // Increased from 40
    const isHealthy = this.data.readyReplicas >= this.data.replicas
    const primaryColor = isHealthy ? 0x00aaff : 0xffd000

    // Outer glow
    this.outerGlow.clear()
    this.outerGlow.roundRect(-width / 2 - 6, -height / 2 - 6, width + 12, height + 12, 8)
    this.outerGlow.fill({ color: primaryColor, alpha: 0.08 })

    // Main building shape
    this.bg.clear()
    this.bg.roundRect(-width / 2, -height / 2, width, height, 6)
    this.bg.fill({ color: 0x0a0f14 })
    this.bg.stroke({ color: primaryColor, width: 2 })

    // Top accent bar (holographic header)
    this.bg.roundRect(-width / 2, -height / 2, width, 8, 6)
    this.bg.fill({ color: primaryColor, alpha: 0.8 })

    // Inner detail lines
    this.innerDetail.clear()

    // Horizontal scan lines
    for (let i = 0; i < 3; i++) {
      const y = -height / 2 + 16 + i * 12
      this.innerDetail.moveTo(-width / 2 + 8, y)
      this.innerDetail.lineTo(width / 2 - 8, y)
    }
    this.innerDetail.stroke({ color: primaryColor, width: 1, alpha: 0.15 })

    // Corner brackets
    const bracketSize = 10
    const bracketOffset = 4

    // Top-left bracket
    this.innerDetail.moveTo(-width / 2 + bracketOffset, -height / 2 + bracketOffset + bracketSize)
    this.innerDetail.lineTo(-width / 2 + bracketOffset, -height / 2 + bracketOffset)
    this.innerDetail.lineTo(-width / 2 + bracketOffset + bracketSize, -height / 2 + bracketOffset)

    // Top-right bracket
    this.innerDetail.moveTo(width / 2 - bracketOffset - bracketSize, -height / 2 + bracketOffset)
    this.innerDetail.lineTo(width / 2 - bracketOffset, -height / 2 + bracketOffset)
    this.innerDetail.lineTo(width / 2 - bracketOffset, -height / 2 + bracketOffset + bracketSize)

    // Bottom-left bracket
    this.innerDetail.moveTo(-width / 2 + bracketOffset, height / 2 - bracketOffset - bracketSize)
    this.innerDetail.lineTo(-width / 2 + bracketOffset, height / 2 - bracketOffset)
    this.innerDetail.lineTo(-width / 2 + bracketOffset + bracketSize, height / 2 - bracketOffset)

    // Bottom-right bracket
    this.innerDetail.moveTo(width / 2 - bracketOffset - bracketSize, height / 2 - bracketOffset)
    this.innerDetail.lineTo(width / 2 - bracketOffset, height / 2 - bracketOffset)
    this.innerDetail.lineTo(width / 2 - bracketOffset, height / 2 - bracketOffset - bracketSize)

    this.innerDetail.stroke({ color: primaryColor, width: 1.5, alpha: 0.5 })

    this.drawProgressBar()
  }

  private drawSelectionBorder() {
    this.selectionBorder.clear()

    if (!this.isSelected) {
      this.selectionBorder.visible = false
      return
    }

    this.selectionBorder.visible = true

    // SC2-style selection - green ellipse under the building
    const radiusX = 42
    const radiusY = 20

    // Outer glow
    this.selectionBorder.ellipse(0, 35, radiusX + 4, radiusY + 3)
    this.selectionBorder.fill({ color: 0x00ff00, alpha: 0.12 })

    // Main selection circle - bright green like SC2 buildings
    this.selectionBorder.ellipse(0, 35, radiusX, radiusY)
    this.selectionBorder.stroke({ color: 0x00ff00, width: 2 })

    // Inner subtle fill
    this.selectionBorder.ellipse(0, 35, radiusX - 3, radiusY - 2)
    this.selectionBorder.fill({ color: 0x00ff00, alpha: 0.06 })
  }

  private drawProgressBar() {
    this.progressBar.clear()

    const width = 62
    const height = 4
    const x = -width / 2
    const y = 26

    // Background
    this.progressBar.roundRect(x, y, width, height, 2)
    this.progressBar.fill({ color: 0x1a1a2e })

    // Progress
    const progress = this.data.readyReplicas / Math.max(this.data.replicas, 1)
    const progressWidth = width * progress

    const color = progress >= 1 ? 0x00ffaa : progress > 0.5 ? 0xffd000 : 0xff3366
    this.progressBar.roundRect(x, y, progressWidth, height, 2)
    this.progressBar.fill({ color })
  }

  setSelected(selected: boolean) {
    this.isSelected = selected
    this.drawSelectionBorder()
    this.container.scale.set(selected ? 1.05 : 1)
  }

  setPosition(x: number, y: number) {
    this.container.x = x
    this.container.y = y
  }

  tick() {
    // Pulse outer glow
    this.animPhase += 0.03
    const pulse = 0.6 + Math.sin(this.animPhase) * 0.4
    this.outerGlow.alpha = pulse

    // Selection ring pulse
    if (this.isSelected) {
      const ringPulse = 1 + Math.sin(this.animPhase * 2) * 0.03
      this.selectionBorder.scale.set(ringPulse)
    }
  }

  update(deploy: DeploymentState) {
    this.data = deploy
    this.countText.text = `${deploy.readyReplicas}/${deploy.replicas}`

    // Color based on status
    if (deploy.readyReplicas >= deploy.replicas) {
      this.countText.style.fill = 0x00ffaa
      this.statusText.text = 'READY'
      this.statusText.style.fill = 0x00ffaa
    } else if (deploy.readyReplicas > 0) {
      this.countText.style.fill = 0xffd000
      this.statusText.text = 'SCALING'
      this.statusText.style.fill = 0xffd000
    } else {
      this.countText.style.fill = 0xff3366
      this.statusText.text = 'DEPLOYING'
      this.statusText.style.fill = 0xff3366
    }

    this.drawBuilding()
    this.drawProgressBar()
  }

  destroy() {
    this.container.destroy({ children: true })
  }
}
