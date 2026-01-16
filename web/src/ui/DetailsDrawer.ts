import { useStore, type PodState, type DeploymentState, type ServiceState, type K8sEvent } from '../state/store'
import { sendCommand } from '../network/socket'

export class DetailsDrawer {
  private drawer: HTMLElement | null
  private content: HTMLElement | null
  private nameEl: HTMLElement | null
  private closeBtn: HTMLElement | null

  constructor() {
    this.drawer = document.getElementById('details-drawer')
    this.content = document.getElementById('drawer-content')
    this.nameEl = document.getElementById('drawer-name')
    this.closeBtn = document.getElementById('drawer-close')

    this.setupListeners()
  }

  private setupListeners() {
    // Close button
    this.closeBtn?.addEventListener('click', () => this.close())

    // Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.drawer?.classList.contains('open')) {
        this.close()
      }
    })

    // Listen for selection changes
    useStore.subscribe((state) => {
      if (state.selectedResource) {
        this.showResource(state.selectedResource.kind, state.selectedResource.uid)
      }
    })

    // Double-click to open details (via custom event from selection)
    window.addEventListener('kubestar:selection', ((e: CustomEvent) => {
      const { selected } = e.detail
      if (selected.length === 1) {
        // Open drawer on selection
        const state = useStore.getState()
        if (state.selectedResource) {
          this.showResource(state.selectedResource.kind, state.selectedResource.uid)
        }
      }
    }) as EventListener)
  }

  private showResource(kind: string, uid: string) {
    const state = useStore.getState()

    switch (kind) {
      case 'Pod':
        const pod = state.pods.get(uid)
        if (pod) this.showPod(pod, state.events)
        break
      case 'Deployment':
        const deploy = state.deployments.get(uid)
        if (deploy) this.showDeployment(deploy)
        break
      case 'Service':
        const service = state.services.get(uid)
        if (service) this.showService(service)
        break
    }
  }

  private showPod(pod: PodState, events: K8sEvent[]) {
    if (!this.content || !this.nameEl) return

    this.nameEl.textContent = pod.name
    const phaseClass = pod.phase.toLowerCase()

    // Filter events for this pod
    const podEvents = events.filter(
      (e) => e.involvedKind === 'Pod' && e.involvedName === pod.name
    ).slice(0, 5)

    this.content.innerHTML = `
      <div class="drawer-section">
        <div class="drawer-section-title">STATUS</div>
        <div class="drawer-field">
          <span class="drawer-field-label">Phase</span>
          <span class="drawer-field-value ${phaseClass}">${pod.phase}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Ready</span>
          <span class="drawer-field-value ${pod.ready ? 'running' : 'failed'}">${pod.ready ? 'Yes' : 'No'}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Node</span>
          <span class="drawer-field-value">${pod.nodeName || 'Pending'}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Namespace</span>
          <span class="drawer-field-value">${pod.namespace}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Created</span>
          <span class="drawer-field-value">${this.formatDate(pod.createdAt)}</span>
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">RESOURCES</div>
        <div class="drawer-field">
          <span class="drawer-field-label">CPU Usage</span>
          <span class="drawer-field-value">${pod.cpuUsage != null ? (pod.cpuUsage / 1000).toFixed(2) + ' cores' : '—'}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Memory Usage</span>
          <span class="drawer-field-value">${pod.memUsage != null ? this.formatBytes(pod.memUsage) : '—'}</span>
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">LABELS</div>
        <div class="drawer-labels">
          ${this.renderLabels(pod.labels)}
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">RECENT EVENTS</div>
        <div class="drawer-events">
          ${podEvents.length > 0 ? podEvents.map((e) => `
            <div class="drawer-event-item">
              <div class="drawer-event-reason">${e.reason}</div>
              <div class="drawer-event-message">${this.truncate(e.message, 80)}</div>
              <div class="drawer-event-time">${this.formatDate(e.lastTimestamp)}</div>
            </div>
          `).join('') : '<div class="drawer-logs-loading">No recent events</div>'}
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">LOGS</div>
        <div class="drawer-logs" id="drawer-logs">
          <div class="drawer-logs-loading">Click to load logs...</div>
        </div>
        <button class="drawer-btn" id="load-logs-btn">Load Logs</button>
        <button class="drawer-btn" id="delete-pod-btn" style="border-color: var(--sc-red); color: var(--sc-red);">Delete Pod</button>
      </div>
    `

    // Add event listeners for buttons
    document.getElementById('load-logs-btn')?.addEventListener('click', () => {
      this.loadLogs(pod.namespace, pod.name)
    })

    document.getElementById('delete-pod-btn')?.addEventListener('click', () => {
      if (confirm(`Delete pod ${pod.name}?`)) {
        this.deletePod(pod.namespace, pod.name)
      }
    })

    this.open()
  }

  private showDeployment(deploy: DeploymentState) {
    if (!this.content || !this.nameEl) return

    this.nameEl.textContent = deploy.name
    const healthy = deploy.readyReplicas === deploy.replicas

    this.content.innerHTML = `
      <div class="drawer-section">
        <div class="drawer-section-title">STATUS</div>
        <div class="drawer-field">
          <span class="drawer-field-label">Replicas</span>
          <span class="drawer-field-value">${deploy.readyReplicas} / ${deploy.replicas}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Available</span>
          <span class="drawer-field-value ${healthy ? 'running' : 'pending'}">${deploy.availableReplicas}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Namespace</span>
          <span class="drawer-field-value">${deploy.namespace}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Created</span>
          <span class="drawer-field-value">${this.formatDate(deploy.createdAt)}</span>
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">ACTIONS</div>
        <button class="drawer-btn" id="scale-up-btn">Scale Up (+1)</button>
        <button class="drawer-btn" id="scale-down-btn">Scale Down (-1)</button>
        <button class="drawer-btn" id="restart-btn">Restart Deployment</button>
      </div>
    `

    // Add event listeners
    document.getElementById('scale-up-btn')?.addEventListener('click', () => {
      this.scaleDeployment(deploy.namespace, deploy.name, deploy.replicas + 1)
    })

    document.getElementById('scale-down-btn')?.addEventListener('click', () => {
      if (deploy.replicas > 0) {
        this.scaleDeployment(deploy.namespace, deploy.name, deploy.replicas - 1)
      }
    })

    document.getElementById('restart-btn')?.addEventListener('click', () => {
      this.restartDeployment(deploy.namespace, deploy.name)
    })

    this.open()
  }

  private showService(service: ServiceState) {
    if (!this.content || !this.nameEl) return

    this.nameEl.textContent = service.name

    const portsHtml = service.ports.map((p) => `
      <div class="drawer-field">
        <span class="drawer-field-label">${p.name || 'port'}</span>
        <span class="drawer-field-value">${p.port}${p.nodePort ? ` → ${p.nodePort}` : ''} (${p.protocol})</span>
      </div>
    `).join('')

    this.content.innerHTML = `
      <div class="drawer-section">
        <div class="drawer-section-title">SERVICE INFO</div>
        <div class="drawer-field">
          <span class="drawer-field-label">Type</span>
          <span class="drawer-field-value">${service.type}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Cluster IP</span>
          <span class="drawer-field-value">${service.clusterIP}</span>
        </div>
        ${service.externalIP ? `
        <div class="drawer-field">
          <span class="drawer-field-label">External IP</span>
          <span class="drawer-field-value">${service.externalIP}</span>
        </div>
        ` : ''}
        <div class="drawer-field">
          <span class="drawer-field-label">Namespace</span>
          <span class="drawer-field-value">${service.namespace}</span>
        </div>
        <div class="drawer-field">
          <span class="drawer-field-label">Created</span>
          <span class="drawer-field-value">${this.formatDate(service.createdAt)}</span>
        </div>
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">PORTS</div>
        ${portsHtml}
      </div>

      <div class="drawer-section">
        <div class="drawer-section-title">SELECTOR</div>
        <div class="drawer-labels">
          ${this.renderLabels(service.selector)}
        </div>
      </div>
    `

    this.open()
  }

  private renderLabels(labels: Record<string, string> | null): string {
    if (!labels || Object.keys(labels).length === 0) {
      return '<span class="drawer-label">No labels</span>'
    }

    return Object.entries(labels)
      .slice(0, 10) // Limit to 10 labels
      .map(([key, value]) => `
        <span class="drawer-label">
          <span class="drawer-label-key">${this.truncate(key, 20)}</span>: ${this.truncate(value, 20)}
        </span>
      `).join('')
  }

  private async loadLogs(namespace: string, name: string) {
    const logsEl = document.getElementById('drawer-logs')
    if (!logsEl) return

    logsEl.innerHTML = '<div class="drawer-logs-loading">Loading logs...</div>'

    try {
      const response = await fetch(`/api/pods/${namespace}/${name}/logs?lines=100`)
      if (response.ok) {
        const logs = await response.text()
        logsEl.textContent = logs || 'No logs available'
      } else {
        logsEl.textContent = `Error: ${response.statusText}`
      }
    } catch (err) {
      logsEl.textContent = `Error loading logs: ${err}`
    }
  }

  private deletePod(namespace: string, name: string) {
    sendCommand({ action: 'delete', kind: 'Pod', namespace, name })
    this.close()
  }

  private scaleDeployment(namespace: string, name: string, replicas: number) {
    sendCommand({ action: 'scale', kind: 'Deployment', namespace, name, replicas })
  }

  private restartDeployment(namespace: string, name: string) {
    sendCommand({ action: 'restart', kind: 'Deployment', namespace, name })
  }

  private formatDate(dateStr: string): string {
    const date = new Date(dateStr)
    return date.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  private formatBytes(bytes: number): string {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB'
  }

  private truncate(str: string, len: number): string {
    return str.length > len ? str.slice(0, len - 1) + '…' : str
  }

  open() {
    this.drawer?.classList.add('open')
  }

  close() {
    this.drawer?.classList.remove('open')
  }
}
