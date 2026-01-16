import { Container, Graphics } from 'pixi.js'
import { useStore } from '../state/store'

export interface Selectable {
  container: Container
  data: { uid: string; kind?: string }
  setSelected(selected: boolean): void
}

export class SelectionManager {
  private container: Container
  private selectionBox: Graphics
  private selectedUnits: Set<string> = new Set()

  // Box select state
  private isBoxSelecting = false
  private boxStartX = 0
  private boxStartY = 0
  private boxEndX = 0
  private boxEndY = 0

  // References to selectable entities
  private selectables: Map<string, Selectable> = new Map()

  constructor(stage: Container) {
    this.container = new Container()
    this.container.zIndex = 1000
    stage.addChild(this.container)

    // Selection box rectangle
    this.selectionBox = new Graphics()
    this.selectionBox.visible = false
    this.container.addChild(this.selectionBox)
  }

  registerSelectable(uid: string, entity: Selectable) {
    this.selectables.set(uid, entity)
  }

  unregisterSelectable(uid: string) {
    this.selectables.delete(uid)
    this.selectedUnits.delete(uid)
  }

  startBoxSelect(x: number, y: number) {
    this.isBoxSelecting = true
    this.boxStartX = x
    this.boxStartY = y
    this.boxEndX = x
    this.boxEndY = y
    this.selectionBox.visible = true
  }

  updateBoxSelect(x: number, y: number) {
    if (!this.isBoxSelecting) return

    this.boxEndX = x
    this.boxEndY = y
    this.drawSelectionBox()
  }

  endBoxSelect(shiftKey: boolean) {
    if (!this.isBoxSelecting) return

    this.isBoxSelecting = false
    this.selectionBox.visible = false

    // Find all units within the selection box
    const minX = Math.min(this.boxStartX, this.boxEndX)
    const maxX = Math.max(this.boxStartX, this.boxEndX)
    const minY = Math.min(this.boxStartY, this.boxEndY)
    const maxY = Math.max(this.boxStartY, this.boxEndY)

    // If it's a tiny box, treat it as a click
    if (Math.abs(maxX - minX) < 5 && Math.abs(maxY - minY) < 5) {
      return
    }

    if (!shiftKey) {
      this.clearSelection()
    }

    for (const [uid, entity] of this.selectables) {
      const bounds = entity.container.getBounds()
      if (
        bounds.x >= minX &&
        bounds.x + bounds.width <= maxX &&
        bounds.y >= minY &&
        bounds.y + bounds.height <= maxY
      ) {
        this.selectUnit(uid)
      }
    }

    this.updateStore()
  }

  clickSelect(uid: string, shiftKey: boolean) {
    if (!shiftKey) {
      this.clearSelection()
    }

    if (this.selectedUnits.has(uid)) {
      this.deselectUnit(uid)
    } else {
      this.selectUnit(uid)
    }

    this.updateStore()
  }

  selectUnit(uid: string) {
    this.selectedUnits.add(uid)
    const entity = this.selectables.get(uid)
    if (entity) {
      entity.setSelected(true)
    }
  }

  deselectUnit(uid: string) {
    this.selectedUnits.delete(uid)
    const entity = this.selectables.get(uid)
    if (entity) {
      entity.setSelected(false)
    }
  }

  clearSelection() {
    for (const uid of this.selectedUnits) {
      const entity = this.selectables.get(uid)
      if (entity) {
        entity.setSelected(false)
      }
    }
    this.selectedUnits.clear()
  }

  getSelectedUnits(): string[] {
    return Array.from(this.selectedUnits)
  }

  private drawSelectionBox() {
    this.selectionBox.clear()

    const x = Math.min(this.boxStartX, this.boxEndX)
    const y = Math.min(this.boxStartY, this.boxEndY)
    const width = Math.abs(this.boxEndX - this.boxStartX)
    const height = Math.abs(this.boxEndY - this.boxStartY)

    // Green selection box like in Starcraft
    this.selectionBox.rect(x, y, width, height)
    this.selectionBox.fill({ color: 0x00ff88, alpha: 0.1 })
    this.selectionBox.stroke({ color: 0x00ff88, width: 1 })
  }

  private updateStore() {
    const store = useStore.getState()
    const selected = this.getSelectedUnits()

    if (selected.length === 1) {
      // Single selection - determine kind from the selectable
      const entity = this.selectables.get(selected[0])
      if (entity?.data.kind) {
        store.selectResource(entity.data.kind, selected[0])
      }
    } else {
      store.clearSelection()
    }

    // Emit custom event for command card
    window.dispatchEvent(
      new CustomEvent('kubestar:selection', {
        detail: { selected },
      })
    )
  }

  // Control groups (1-9 + 0)
  private controlGroups: Map<number, Set<string>> = new Map()

  assignControlGroup(groupNum: number) {
    this.controlGroups.set(groupNum, new Set(this.selectedUnits))
  }

  recallControlGroup(groupNum: number, additive: boolean) {
    const group = this.controlGroups.get(groupNum)
    if (!group) return

    if (!additive) {
      this.clearSelection()
    }

    for (const uid of group) {
      if (this.selectables.has(uid)) {
        this.selectUnit(uid)
      }
    }

    this.updateStore()
  }
}
