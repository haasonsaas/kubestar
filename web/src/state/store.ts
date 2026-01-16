import { create } from 'zustand'

// Types matching the Go backend
export interface PodState {
  uid: string
  name: string
  namespace: string
  nodeName: string
  phase: string
  ready: boolean
  labels: Record<string, string>
  cpuUsage: number
  memUsage: number
  createdAt: string
}

export interface NodeState {
  uid: string
  name: string
  ready: boolean
  cpuCapacity: number
  memCapacity: number
  cpuAllocatable: number
  memAllocatable: number
  podCount: number
  createdAt: string
}

export interface DeploymentState {
  uid: string
  name: string
  namespace: string
  replicas: number
  readyReplicas: number
  availableReplicas: number
  createdAt: string
}

export interface StatefulSetState {
  uid: string
  name: string
  namespace: string
  replicas: number
  readyReplicas: number
  currentReplicas: number
  createdAt: string
}

export interface ServicePort {
  name: string
  port: number
  targetPort: number
  nodePort?: number
  protocol: string
}

export interface ServiceState {
  uid: string
  name: string
  namespace: string
  type: string // ClusterIP, NodePort, LoadBalancer
  clusterIP: string
  externalIP?: string
  ports: ServicePort[]
  selector: Record<string, string>
  createdAt: string
}

export interface K8sEvent {
  uid: string
  type: string // Normal, Warning
  reason: string
  message: string
  involvedKind: string
  involvedName: string
  involvedNamespace: string
  count: number
  firstTimestamp: string
  lastTimestamp: string
}

export interface Alert {
  id: string
  severity: 'critical' | 'warning' | 'info'
  kind: string
  name: string
  namespace: string
  message: string
  timestamp: string
}

export interface AppError {
  id: string
  code: string
  message: string
  details?: string
  timestamp: string
  dismissed?: boolean
}

export interface ClusterStats {
  totalCpu: number
  usedCpu: number
  totalMem: number
  usedMem: number
  totalPods: number
  runningPods: number
  totalNodes: number
  readyNodes: number
}

export interface GameState {
  // Resources
  pods: Map<string, PodState>
  nodes: Map<string, NodeState>
  deployments: Map<string, DeploymentState>
  statefulSets: Map<string, StatefulSetState>
  services: Map<string, ServiceState>
  events: K8sEvent[]

  // UI state
  namespaces: string[]
  selectedNamespace: string | null
  selectedResource: { kind: string; uid: string } | null
  alerts: Alert[]
  errors: AppError[]
  stats: ClusterStats

  // Actions
  addPod: (pod: PodState) => void
  updatePod: (pod: PodState) => void
  removePod: (uid: string) => void

  addNode: (node: NodeState) => void
  updateNode: (node: NodeState) => void
  removeNode: (uid: string) => void

  addDeployment: (deploy: DeploymentState) => void
  updateDeployment: (deploy: DeploymentState) => void
  removeDeployment: (uid: string) => void

  addStatefulSet: (ss: StatefulSetState) => void
  updateStatefulSet: (ss: StatefulSetState) => void
  removeStatefulSet: (uid: string) => void

  addService: (service: ServiceState) => void
  updateService: (service: ServiceState) => void
  removeService: (uid: string) => void

  addEvent: (event: K8sEvent) => void

  addAlert: (alert: Alert) => void
  dismissAlert: (id: string) => void

  addError: (error: AppError) => void
  dismissError: (id: string) => void

  selectNamespace: (ns: string | null) => void
  selectResource: (kind: string, uid: string) => void
  clearSelection: () => void
}

export const useStore = create<GameState>((set, get) => ({
  pods: new Map(),
  nodes: new Map(),
  deployments: new Map(),
  statefulSets: new Map(),
  services: new Map(),
  events: [],
  namespaces: [],
  selectedNamespace: null,
  selectedResource: null,
  alerts: [],
  errors: [],
  stats: {
    totalCpu: 0,
    usedCpu: 0,
    totalMem: 0,
    usedMem: 0,
    totalPods: 0,
    runningPods: 0,
    totalNodes: 0,
    readyNodes: 0,
  },

  // Pod actions
  addPod: (pod) =>
    set((state) => {
      const pods = new Map(state.pods)
      pods.set(pod.uid, pod)

      // Track namespace
      const namespaces = state.namespaces.includes(pod.namespace)
        ? state.namespaces
        : [...state.namespaces, pod.namespace].sort()

      return { pods, namespaces, stats: recalculateStats(get()) }
    }),

  updatePod: (pod) =>
    set((state) => {
      const pods = new Map(state.pods)
      pods.set(pod.uid, pod)
      return { pods, stats: recalculateStats(get()) }
    }),

  removePod: (uid) =>
    set((state) => {
      const pods = new Map(state.pods)
      pods.delete(uid)
      return { pods, stats: recalculateStats(get()) }
    }),

  // Node actions
  addNode: (node) =>
    set((state) => {
      const nodes = new Map(state.nodes)
      nodes.set(node.uid, node)
      return { nodes, stats: recalculateStats(get()) }
    }),

  updateNode: (node) =>
    set((state) => {
      const nodes = new Map(state.nodes)
      nodes.set(node.uid, node)
      return { nodes, stats: recalculateStats(get()) }
    }),

  removeNode: (uid) =>
    set((state) => {
      const nodes = new Map(state.nodes)
      nodes.delete(uid)
      return { nodes, stats: recalculateStats(get()) }
    }),

  // Deployment actions
  addDeployment: (deploy) =>
    set((state) => {
      const deployments = new Map(state.deployments)
      deployments.set(deploy.uid, deploy)
      return { deployments }
    }),

  updateDeployment: (deploy) =>
    set((state) => {
      const deployments = new Map(state.deployments)
      deployments.set(deploy.uid, deploy)
      return { deployments }
    }),

  removeDeployment: (uid) =>
  set((state) => {
  const deployments = new Map(state.deployments)
  deployments.delete(uid)
  return { deployments }
  }),

  // StatefulSet actions
  addStatefulSet: (ss) =>
    set((state) => {
      const statefulSets = new Map(state.statefulSets)
      statefulSets.set(ss.uid, ss)
      return { statefulSets }
    }),

  updateStatefulSet: (ss) =>
    set((state) => {
      const statefulSets = new Map(state.statefulSets)
      statefulSets.set(ss.uid, ss)
      return { statefulSets }
    }),

  removeStatefulSet: (uid) =>
    set((state) => {
      const statefulSets = new Map(state.statefulSets)
      statefulSets.delete(uid)
      return { statefulSets }
    }),

  // Service actions
  addService: (service) =>
    set((state) => {
      const services = new Map(state.services)
      services.set(service.uid, service)
      return { services }
    }),

  updateService: (service) =>
    set((state) => {
      const services = new Map(state.services)
      services.set(service.uid, service)
      return { services }
    }),

  removeService: (uid) =>
    set((state) => {
      const services = new Map(state.services)
      services.delete(uid)
      return { services }
    }),

  // Event actions
  addEvent: (event) =>
    set((state) => {
      // Keep last 50 events, dedupe by UID
      const existingIdx = state.events.findIndex((e) => e.uid === event.uid)
      if (existingIdx >= 0) {
        // Update existing event
        const events = [...state.events]
        events[existingIdx] = event
        return { events }
      }
      // Add new event, keep most recent
      const events = [event, ...state.events].slice(0, 50)
      return { events }
    }),

  // Alert actions
  addAlert: (alert) =>
    set((state) => {
      // Dedupe alerts by ID
      if (state.alerts.some((a) => a.id === alert.id)) {
        return state
      }
      // Keep last 5 alerts
      const alerts = [alert, ...state.alerts].slice(0, 5)
      return { alerts }
    }),

  dismissAlert: (id) =>
  set((state) => ({
  alerts: state.alerts.filter((a) => a.id !== id),
  })),

  addError: (error) =>
    set((state) => {
    // Dedupe errors by code and message
    const existingIndex = state.errors.findIndex((e) => e.code === error.code && e.message === error.message && !e.dismissed)
      if (existingIndex >= 0) {
        // Update timestamp of existing error
        const errors = [...state.errors]
        errors[existingIndex].timestamp = error.timestamp
        return { errors }
      }
      // Keep last 5 errors
      const errors = [error, ...state.errors].slice(0, 5)
      return { errors }
    }),

  dismissError: (id) =>
    set((state) => ({
      errors: state.errors.map((e) => e.id === id ? { ...e, dismissed: true } : e),
    })),

  // Selection
  selectNamespace: (ns) => {
    ;(window as any).__selectedNamespace = ns
    set({ selectedNamespace: ns })
  },

  selectResource: (kind, uid) =>
    set({ selectedResource: { kind, uid } }),

  clearSelection: () =>
    set({ selectedResource: null }),
}))

function recalculateStats(state: GameState): ClusterStats {
  let totalCpu = 0
  let totalMem = 0
  let readyNodes = 0

  for (const node of state.nodes.values()) {
    totalCpu += node.cpuCapacity
    totalMem += node.memCapacity
    if (node.ready) readyNodes++
  }

  let runningPods = 0
  let usedCpu = 0
  let usedMem = 0

  for (const pod of state.pods.values()) {
    if (pod.phase === 'Running') {
      runningPods++
      usedCpu += pod.cpuUsage
      usedMem += pod.memUsage
    }
  }

  return {
    totalCpu,
    usedCpu,
    totalMem,
    usedMem,
    totalPods: state.pods.size,
    runningPods,
    totalNodes: state.nodes.size,
    readyNodes,
  }
}
