import { useStore } from '../state/store'
import { sendCommand } from '../network/socket'

interface CommandAction {
  id: string
  label: string
  hotkey: string
  icon: string
  action: () => void
  enabled: () => boolean
}

export class CommandCard {
  private container: HTMLElement
  private selectedPods: string[] = []
  private selectedDeployment: string | null = null
  private selectedStatefulSet: string | null = null

  constructor() {
    this.container = document.getElementById('command-card')!
    this.render()

    // Listen for selection changes
    window.addEventListener('kubestar:selection', ((e: CustomEvent) => {
      this.handleSelectionChange(e.detail.selected)
    }) as EventListener)

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => this.handleKeypress(e))
  }

  private handleSelectionChange(selected: string[]) {
    const store = useStore.getState()

    // Check if selection is pods, deployments, or statefulsets
    this.selectedPods = []
    this.selectedDeployment = null
    this.selectedStatefulSet = null

    for (const uid of selected) {
      if (store.pods.has(uid)) {
        this.selectedPods.push(uid)
      } else if (store.deployments.has(uid)) {
        this.selectedDeployment = uid
      } else if (store.statefulSets.has(uid)) {
        this.selectedStatefulSet = uid
      }
    }

    this.render()
  }

  private getActions(): CommandAction[] {
    const store = useStore.getState()
    const actions: CommandAction[] = []

    if (this.selectedDeployment) {
      const deploy = store.deployments.get(this.selectedDeployment)
      if (deploy) {
        actions.push(
          {
            id: 'scale-up',
            label: 'Scale Up',
            hotkey: 'Q',
            icon: '⬆',
            action: () => this.scaleDeployment(deploy.namespace, deploy.name, deploy.replicas + 1),
            enabled: () => true,
          },
          {
            id: 'scale-down',
            label: 'Scale Down',
            hotkey: 'W',
            icon: '⬇',
            action: () => this.scaleDeployment(deploy.namespace, deploy.name, Math.max(0, deploy.replicas - 1)),
            enabled: () => deploy.replicas > 0,
          },
          {
            id: 'restart',
            label: 'Restart',
            hotkey: 'R',
            icon: '🔄',
            action: () => this.restartDeployment(deploy.namespace, deploy.name),
            enabled: () => true,
          },
          {
            id: 'scale-zero',
            label: 'Scale to 0',
            hotkey: 'X',
            icon: '⏹',
            action: () => this.scaleDeployment(deploy.namespace, deploy.name, 0),
            enabled: () => deploy.replicas > 0,
          }
        )
      }
      }

      if (this.selectedStatefulSet) {
      const ss = store.statefulSets.get(this.selectedStatefulSet)
      if (ss) {
        actions.push(
          {
            id: 'scale-up-ss',
            label: 'Scale Up',
            hotkey: 'Q',
            icon: '⬆',
            action: () => this.scaleStatefulSet(ss.namespace, ss.name, ss.replicas + 1),
            enabled: () => true,
          },
          {
            id: 'scale-down-ss',
            label: 'Scale Down',
            hotkey: 'W',
            icon: '⬇',
            action: () => this.scaleStatefulSet(ss.namespace, ss.name, Math.max(0, ss.replicas - 1)),
            enabled: () => ss.replicas > 0,
          },
          {
            id: 'restart-ss',
            label: 'Restart',
            hotkey: 'R',
            icon: '🔄',
            action: () => this.restartStatefulSet(ss.namespace, ss.name),
            enabled: () => true,
          }
        )
      }
    }

    if (this.selectedPods.length > 0) {
      actions.push(
        {
          id: 'delete-pod',
          label: 'Delete Pod',
          hotkey: 'D',
          icon: '🗑',
          action: () => this.deletePods(),
          enabled: () => true,
        },
        {
          id: 'logs',
          label: 'View Logs',
          hotkey: 'L',
          icon: '📜',
          action: () => this.viewLogs(),
          enabled: () => this.selectedPods.length === 1,
        },
        {
          id: 'describe',
          label: 'Describe',
          hotkey: 'I',
          icon: 'ℹ',
          action: () => this.describePod(),
          enabled: () => this.selectedPods.length === 1,
        }
      )
    }

    return actions
  }

  private render() {
    const store = useStore.getState()
    const actions = this.getActions()

    // Header
    let title = 'No Selection'
    let subtitle = ''
    let portraitType = ''
    let healthPercent = 100
    let healthClass = ''

    if (this.selectedDeployment) {
      const deploy = store.deployments.get(this.selectedDeployment)
      if (deploy) {
        title = deploy.name
        subtitle = `Deployment · ${deploy.readyReplicas}/${deploy.replicas} ready`
        portraitType = 'deployment'
        healthPercent = deploy.replicas > 0 ? (deploy.readyReplicas / deploy.replicas) * 100 : 100
        healthClass = healthPercent < 50 ? 'danger' : healthPercent < 100 ? 'warning' : ''
      }
    } else if (this.selectedPods.length === 1) {
      const pod = store.pods.get(this.selectedPods[0])
      if (pod) {
        title = pod.name
        subtitle = `Pod · ${pod.phase} · ${pod.nodeName}`
        portraitType = 'pod'
        healthPercent = pod.ready ? 100 : 30
        healthClass = pod.phase === 'Running' ? (pod.ready ? '' : 'warning') : 'danger'
      }
    } else if (this.selectedPods.length > 1) {
      title = `${this.selectedPods.length} Pods`
      subtitle = 'Multiple selection'
      portraitType = 'multi'
      // Calculate average health for multi-selection
      let readyCount = 0
      for (const uid of this.selectedPods) {
        const pod = store.pods.get(uid)
        if (pod?.ready) readyCount++
      }
      healthPercent = (readyCount / this.selectedPods.length) * 100
      healthClass = healthPercent < 50 ? 'danger' : healthPercent < 100 ? 'warning' : ''
    }

    // SVG wireframe icons
    const wireframes = {
      pod: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2">
        <!-- Hexagonal pod shape -->
        <polygon points="50,10 90,30 90,70 50,90 10,70 10,30" stroke-width="3"/>
        <polygon points="50,25 75,38 75,62 50,75 25,62 25,38" stroke-width="2" opacity="0.6"/>
        <circle cx="50" cy="50" r="10" fill="currentColor" opacity="0.8"/>
        <circle cx="50" cy="50" r="4" fill="white" opacity="0.9"/>
        <!-- Data lines -->
        <line x1="50" y1="35" x2="50" y2="15" stroke-width="1" opacity="0.4"/>
        <line x1="65" y1="45" x2="82" y2="32" stroke-width="1" opacity="0.4"/>
        <line x1="65" y1="55" x2="82" y2="68" stroke-width="1" opacity="0.4"/>
      </svg>`,
      deployment: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2">
        <!-- Building/factory shape -->
        <rect x="15" y="35" width="70" height="55" rx="3" stroke-width="3"/>
        <rect x="20" y="25" width="60" height="15" rx="2" stroke-width="2"/>
        <rect x="30" y="15" width="40" height="15" rx="2" stroke-width="2" opacity="0.7"/>
        <!-- Windows/lights -->
        <rect x="25" y="50" width="12" height="12" fill="currentColor" opacity="0.3"/>
        <rect x="44" y="50" width="12" height="12" fill="currentColor" opacity="0.3"/>
        <rect x="63" y="50" width="12" height="12" fill="currentColor" opacity="0.3"/>
        <!-- Door -->
        <rect x="40" y="70" width="20" height="20" fill="currentColor" opacity="0.4"/>
        <!-- Antenna -->
        <line x1="50" y1="15" x2="50" y2="5" stroke-width="2"/>
        <circle cx="50" cy="5" r="2" fill="currentColor"/>
      </svg>`,
      multi: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2">
        <!-- Multiple overlapping hexagons -->
        <polygon points="35,20 55,30 55,50 35,60 15,50 15,30" stroke-width="2" opacity="0.5"/>
        <polygon points="65,20 85,30 85,50 65,60 45,50 45,30" stroke-width="2" opacity="0.5"/>
        <polygon points="50,40 70,50 70,70 50,80 30,70 30,50" stroke-width="3"/>
        <circle cx="50" cy="60" r="6" fill="currentColor" opacity="0.8"/>
        <!-- Count indicator -->
        <circle cx="75" cy="25" r="12" fill="currentColor" opacity="0.6"/>
      </svg>`,
      empty: `<svg viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="1" opacity="0.3">
        <rect x="20" y="20" width="60" height="60" rx="4" stroke-dasharray="5,5"/>
        <line x1="30" y1="50" x2="70" y2="50"/>
        <line x1="50" y1="30" x2="50" y2="70"/>
      </svg>`
    }

    const selectedWireframe = portraitType ? wireframes[portraitType as keyof typeof wireframes] : wireframes.empty

    if (!portraitType) {
      // No selection state
      this.container.innerHTML = `
        <div class="unit-portrait">
          <div class="portrait-wireframe">
            ${wireframes.empty}
          </div>
        </div>
        <div class="command-section">
          <div class="no-selection">NO SELECTION</div>
        </div>
      `
      return
    }

    this.container.innerHTML = `
      <div class="unit-portrait">
        <div class="portrait-wireframe ${portraitType}">
          ${selectedWireframe}
          <div class="portrait-scan"></div>
        </div>
        <div class="portrait-health">
          <div class="portrait-health-fill ${healthClass}" style="width: ${healthPercent}%"></div>
        </div>
      </div>
      <div class="command-section">
        <div class="command-header">
          <div class="command-title">${title}</div>
          <div class="command-subtitle">${subtitle}</div>
        </div>
        <div class="command-grid">
          ${actions
            .map(
              (action) => `
            <button
              class="command-btn ${action.enabled() ? '' : 'disabled'}"
              data-action="${action.id}"
              ${action.enabled() ? '' : 'disabled'}
            >
              <span class="command-icon">${action.icon}</span>
              <span class="command-label">${action.label}</span>
              <span class="command-hotkey">${action.hotkey}</span>
            </button>
          `
            )
            .join('')}
        </div>
      </div>
    `

    // Add click handlers
    this.container.querySelectorAll('.command-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const actionId = btn.getAttribute('data-action')
        const action = actions.find((a) => a.id === actionId)
        if (action && action.enabled()) {
          action.action()
        }
      })
    })
  }

  private handleKeypress(e: KeyboardEvent) {
    // Ignore if typing in an input
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return
    }

    const actions = this.getActions()
    const action = actions.find((a) => a.hotkey.toLowerCase() === e.key.toLowerCase())

    if (action && action.enabled()) {
      e.preventDefault()
      action.action()
    }
  }

  private scaleDeployment(namespace: string, name: string, replicas: number) {
    sendCommand({
      action: 'scale',
      kind: 'Deployment',
      namespace,
      name,
      replicas,
    })

    // Optimistic update
    const store = useStore.getState()
    const deploy = store.deployments.get(this.selectedDeployment!)
    if (deploy) {
      store.updateDeployment({ ...deploy, replicas })
    }

    this.render()
  }

  private restartDeployment(namespace: string, name: string) {
    sendCommand({
      action: 'restart',
      kind: 'Deployment',
      namespace,
      name,
    })
  }

  private scaleStatefulSet(namespace: string, name: string, replicas: number) {
    sendCommand({
      action: 'scale',
      kind: 'StatefulSet',
      namespace,
      name,
      replicas,
    })

    // Optimistic update
    const store = useStore.getState()
    const ss = store.statefulSets.get(this.selectedStatefulSet!)
    if (ss) {
      store.updateStatefulSet({ ...ss, replicas })
    }

    this.render()
  }

  private restartStatefulSet(namespace: string, name: string) {
    sendCommand({
      action: 'restart',
      kind: 'StatefulSet',
      namespace,
      name,
    })
  }

  private deletePods() {
    const store = useStore.getState()

    for (const uid of this.selectedPods) {
      const pod = store.pods.get(uid)
      if (pod) {
        sendCommand({
          action: 'delete',
          kind: 'Pod',
          namespace: pod.namespace,
          name: pod.name,
        })
      }
    }
  }

  private viewLogs() {
    const store = useStore.getState()
    const pod = store.pods.get(this.selectedPods[0])
    if (!pod) return

    // Emit event for log viewer
    window.dispatchEvent(
      new CustomEvent('kubestar:viewlogs', {
        detail: { namespace: pod.namespace, name: pod.name },
      })
    )
  }

  private describePod() {
    const store = useStore.getState()
    const pod = store.pods.get(this.selectedPods[0])
    if (!pod) return

    window.dispatchEvent(
      new CustomEvent('kubestar:describe', {
        detail: { kind: 'Pod', namespace: pod.namespace, name: pod.name },
      })
    )
  }
}

// CSS styles for command card (add to index.html)
export const commandCardStyles = `
.command-header {
  margin-bottom: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid #333;
}

.command-title {
  font-size: 14px;
  font-weight: bold;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.command-subtitle {
  font-size: 11px;
  color: #888;
  margin-top: 4px;
}

.command-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
}

.command-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 8px;
  background: rgba(255,255,255,0.05);
  border: 1px solid #333;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s;
  color: #ccc;
}

.command-btn:hover:not(.disabled) {
  background: rgba(0,255,136,0.1);
  border-color: #00ff88;
  color: #00ff88;
}

.command-btn.disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.command-icon {
  font-size: 18px;
  margin-bottom: 4px;
}

.command-label {
  font-size: 10px;
}

.command-hotkey {
  font-size: 9px;
  color: #ffcc00;
  margin-top: 2px;
}
`
