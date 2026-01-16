import { useStore } from '../state/store'
import type { PodState, NodeState, DeploymentState, StatefulSetState, ServiceState, K8sEvent, Alert } from '../state/store'

interface GameEvent {
  type: 'ADDED' | 'MODIFIED' | 'DELETED'
  kind: 'Pod' | 'Node' | 'Deployment' | 'StatefulSet' | 'Service' | 'Event'
  resource: any
  timestamp: string
}

interface ErrorMessage {
  code: string
  message: string
  details?: string
}

interface WSMessage {
  type: 'event' | 'alert' | 'error'
  payload: GameEvent | Alert | ErrorMessage
}

let ws: WebSocket | null = null
let reconnectTimeout: number | null = null
const RECONNECT_DELAY = 3000

export function connectWebSocket(): WebSocket {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const wsUrl = `${protocol}//${window.location.host}/ws`

  console.log('Connecting to WebSocket:', wsUrl)
  ws = new WebSocket(wsUrl)

  ws.onopen = () => {
    console.log('✅ WebSocket connected')
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout)
      reconnectTimeout = null
    }
  }

  ws.onmessage = (event) => {
    // Handle batched messages (newline separated)
    const messages = event.data.split('\n')

    for (const msgStr of messages) {
      if (!msgStr.trim()) continue

      try {
        const msg: WSMessage = JSON.parse(msgStr)
        handleMessage(msg)
      } catch (err) {
        console.error('Failed to parse message:', err)
      }
    }
  }

  ws.onerror = (error) => {
    console.error('WebSocket error:', error)
  }

  ws.onclose = () => {
    console.log('WebSocket disconnected, reconnecting...')
    scheduleReconnect()
  }

  return ws
}

function scheduleReconnect() {
  if (reconnectTimeout) return

  reconnectTimeout = window.setTimeout(() => {
    reconnectTimeout = null
    connectWebSocket()
  }, RECONNECT_DELAY)
}

function handleMessage(msg: WSMessage) {
  if (msg.type === 'alert') {
    handleAlert(msg.payload as Alert)
    return
  }

  if (msg.type === 'error') {
    handleError(msg.payload as ErrorMessage)
    return
  }

  if (msg.type === 'event') {
    handleEvent(msg.payload as GameEvent)
  }
}

function handleEvent(event: GameEvent) {
  const store = useStore.getState()
  const { type, kind, resource } = event

  switch (kind) {
    case 'Pod':
      handlePodEvent(type, resource as PodState, store)
      break
    case 'Node':
      handleNodeEvent(type, resource as NodeState, store)
      break
    case 'Deployment':
      handleDeploymentEvent(type, resource as DeploymentState, store)
      break
    case 'StatefulSet':
      handleStatefulSetEvent(type, resource as StatefulSetState, store)
      break
    case 'Service':
      handleServiceEvent(type, resource as ServiceState, store)
      break
    case 'Event':
      handleK8sEvent(type, resource as K8sEvent, store)
      break
  }
}

function handlePodEvent(
  type: string,
  pod: PodState,
  store: ReturnType<typeof useStore.getState>
) {
  switch (type) {
    case 'ADDED':
      store.addPod(pod)
      break
    case 'MODIFIED':
      store.updatePod(pod)
      break
    case 'DELETED':
      store.removePod(pod.uid)
      break
  }
}

function handleNodeEvent(
  type: string,
  node: NodeState,
  store: ReturnType<typeof useStore.getState>
) {
  switch (type) {
    case 'ADDED':
      store.addNode(node)
      break
    case 'MODIFIED':
      store.updateNode(node)
      break
    case 'DELETED':
      store.removeNode(node.uid)
      break
  }
}

function handleDeploymentEvent(
  type: string,
  deploy: DeploymentState,
  store: ReturnType<typeof useStore.getState>
) {
  switch (type) {
    case 'ADDED':
      store.addDeployment(deploy)
      break
    case 'MODIFIED':
      store.updateDeployment(deploy)
      break
    case 'DELETED':
      store.removeDeployment(deploy.uid)
      break
  }
}

function handleStatefulSetEvent(
  type: string,
  ss: StatefulSetState,
  store: ReturnType<typeof useStore.getState>
) {
  switch (type) {
    case 'ADDED':
      store.addStatefulSet(ss)
      break
    case 'MODIFIED':
      store.updateStatefulSet(ss)
      break
    case 'DELETED':
      store.removeStatefulSet(ss.uid)
      break
  }
}

function handleServiceEvent(
  type: string,
  service: ServiceState,
  store: ReturnType<typeof useStore.getState>
) {
  switch (type) {
    case 'ADDED':
      store.addService(service)
      break
    case 'MODIFIED':
      store.updateService(service)
      break
    case 'DELETED':
      store.removeService(service.uid)
      break
  }
}

function handleK8sEvent(
  type: string,
  event: K8sEvent,
  store: ReturnType<typeof useStore.getState>
) {
  // K8s events are always "added" - they're informational logs
  if (type === 'ADDED' || type === 'MODIFIED') {
    store.addEvent(event)
  }
}

function handleAlert(alert: Alert) {
  const store = useStore.getState()
  store.addAlert(alert)

  // Play alert sound
  playAlertSound(alert.severity)
}

function handleError(error: ErrorMessage) {
  const store = useStore.getState()
  const appError = {
    id: `error-${Date.now()}-${Math.random()}`,
    code: error.code,
    message: error.message,
    details: error.details,
    timestamp: new Date().toISOString(),
    dismissed: false,
  }
  store.addError(appError)

  // Log to console for debugging
  console.error('Server error:', error)
}

function playAlertSound(severity: string) {
  // Create a simple beep using Web Audio API
  try {
    const audioContext = new (window.AudioContext ||
      (window as any).webkitAudioContext)()
    const oscillator = audioContext.createOscillator()
    const gainNode = audioContext.createGain()

    oscillator.connect(gainNode)
    gainNode.connect(audioContext.destination)

    // Different frequencies for different severity
    const freq = severity === 'critical' ? 440 : severity === 'warning' ? 330 : 220
    oscillator.frequency.value = freq
    oscillator.type = 'square'

    gainNode.gain.value = 0.1

    oscillator.start()
    oscillator.stop(audioContext.currentTime + 0.15)
  } catch {
    // Audio not available
  }
}

// Send commands to the server
export function sendCommand(cmd: {
  action: string
  kind: string
  name: string
  namespace: string
  replicas?: number
}) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(cmd))
  }
}
