import { useStore, type ClusterStats, type Alert, type K8sEvent, type AppError } from '../state/store'

export function setupHUD() {
  // Initialize events timeline
  initEventsTimeline()

  // Subscribe to store updates
  useStore.subscribe((state) => {
  updateResourceBar(state.stats)
  updateAlerts(state.alerts)
  updateErrors(state.errors)
  updateNamespaceTabs(state.namespaces, state.selectedNamespace)
    updateEventsTimeline(state.events)
  })
}

function updateResourceBar(stats: ClusterStats) {
  // CPU
  const cpuEl = document.getElementById('cpu-usage')
  if (cpuEl) {
    const usedCores = (stats.usedCpu / 1000).toFixed(1)
    const totalCores = (stats.totalCpu / 1000).toFixed(1)
    cpuEl.textContent = `${usedCores} / ${totalCores}`
  }

  // Memory
  const memEl = document.getElementById('mem-usage')
  if (memEl) {
    const usedGb = (stats.usedMem / (1024 * 1024 * 1024)).toFixed(1)
    const totalGb = (stats.totalMem / (1024 * 1024 * 1024)).toFixed(1)
    memEl.textContent = `${usedGb}G / ${totalGb}G`
  }

  // Pods
  const podEl = document.getElementById('pod-count')
  if (podEl) {
    podEl.textContent = `${stats.runningPods} / ${stats.totalPods}`
  }

  // Nodes
  const nodeEl = document.getElementById('node-count')
  if (nodeEl) {
    nodeEl.textContent = `${stats.readyNodes} / ${stats.totalNodes}`
  }
}

function updateAlerts(alerts: Alert[]) {
  const container = document.getElementById('alerts')
  if (!container) return

  container.innerHTML = ''

  for (const alert of alerts) {
    const el = document.createElement('div')
    el.className = `alert alert-${alert.severity}`
    el.innerHTML = `
      <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
        <strong>${alert.kind}</strong>
        <span style="font-size: 10px; opacity: 0.7;">${formatTime(alert.timestamp)}</span>
      </div>
      <div>${alert.name}</div>
      <div style="font-size: 10px; opacity: 0.8;">${alert.message}</div>
    `

    // Dismiss on click
    el.style.cursor = 'pointer'
    el.onclick = () => useStore.getState().dismissAlert(alert.id)

    container.appendChild(el)
  }
}

function updateErrors(errors: AppError[]) {
  const container = document.getElementById('errors')
  if (!container) return

  container.innerHTML = ''

  // Only show active (non-dismissed) errors
  const activeErrors = errors.filter(e => !e.dismissed)

  for (const error of activeErrors) {
    const el = document.createElement('div')
    el.className = 'error error-critical'
    el.innerHTML = `
      <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
        <strong>Error</strong>
        <span style="font-size: 10px; opacity: 0.7;">${formatTime(error.timestamp)}</span>
      </div>
      <div>${error.message}</div>
      <div style="font-size: 9px; opacity: 0.6; margin-top: 2px;">${error.code}</div>
      ${error.details ? `<div style="font-size: 9px; opacity: 0.7; margin-top: 2px;">${error.details}</div>` : ''}
    `

    // Dismiss on click
    el.style.cursor = 'pointer'
    el.onclick = () => useStore.getState().dismissError(error.id)

    container.appendChild(el)
  }
}

function updateNamespaceTabs(namespaces: string[], selected: string | null) {
  const container = document.getElementById('namespace-tabs')
  if (!container) return

  container.innerHTML = ''

  // "All" tab
  const allTab = createTab('All', 0, selected === null)
  allTab.onclick = () => useStore.getState().selectNamespace(null)
  container.appendChild(allTab)

  // Namespace tabs (up to 9 for hotkeys)
  namespaces.slice(0, 9).forEach((ns, i) => {
    const tab = createTab(ns, i + 1, selected === ns)
    tab.onclick = () => useStore.getState().selectNamespace(ns)
    container.appendChild(tab)
  })
}

function createTab(name: string, hotkey: number, active: boolean): HTMLElement {
  const tab = document.createElement('div')
  tab.className = `namespace-tab${active ? ' active' : ''}`

  if (hotkey > 0) {
    tab.innerHTML = `<span class="hotkey">${hotkey}</span>${truncate(name, 10)}`
  } else {
    tab.innerHTML = `<span class="hotkey">~</span>${name}`
  }

  return tab
}

function truncate(str: string, len: number): string {
  return str.length > len ? str.slice(0, len - 1) + '…' : str
}

function formatTime(timestamp: string): string {
  const date = new Date(timestamp)
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function initEventsTimeline() {
  const container = document.getElementById('events-timeline')
  if (!container) return

  container.innerHTML = `
    <div class="events-header">
      <span>EVENTS LOG</span>
      <span id="events-count">0</span>
    </div>
    <div class="events-list" id="events-list">
      <div class="events-empty">Waiting for events...</div>
    </div>
  `
}

function updateEventsTimeline(events: K8sEvent[]) {
  const listEl = document.getElementById('events-list')
  const countEl = document.getElementById('events-count')
  if (!listEl) return

  if (events.length === 0) {
    listEl.innerHTML = '<div class="events-empty">Waiting for events...</div>'
    if (countEl) countEl.textContent = '0'
    return
  }

  if (countEl) countEl.textContent = events.length.toString()

  // Only show last 20 events in UI
  const displayEvents = events.slice(0, 20)

  listEl.innerHTML = displayEvents
    .map((event) => {
      const typeClass = event.type.toLowerCase()
      const timeStr = formatTime(event.lastTimestamp)

      return `
        <div class="event-item">
          <span class="event-type ${typeClass}">${event.type === 'Warning' ? '⚠' : '✓'}</span>
          <div class="event-content">
            <div class="event-reason">${event.reason}</div>
            <div class="event-target">${event.involvedKind}/${event.involvedName}</div>
            <div class="event-message" title="${escapeHtml(event.message)}">${truncate(event.message, 60)}</div>
          </div>
          <span class="event-time">${timeStr}</span>
        </div>
      `
    })
    .join('')
}

function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}
