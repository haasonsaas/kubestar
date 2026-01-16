import { Game } from './game/Game'
import { connectWebSocket } from './network/socket'
import { useStore } from './state/store'
import { setupHUD } from './ui/hud'
import { CommandCard } from './ui/CommandCard'
import { DetailsDrawer } from './ui/DetailsDrawer'
import { audio } from './game/Audio'

async function main() {
  console.log('🚀 Kubestar starting...')

  // Initialize the game renderer
  const game = new Game()
  await game.init()

  // Connect to WebSocket
  connectWebSocket()

  // Set up HUD updates
  setupHUD()

  // Initialize command card
  new CommandCard()

  // Initialize details drawer
  new DetailsDrawer()

  // Subscribe to state changes
  useStore.subscribe((state) => {
    game.updateEntities(state)
  })

  // Handle alerts with sound
  useStore.subscribe((state, prevState) => {
    if (state.alerts.length > prevState.alerts.length) {
      const newAlert = state.alerts[0]
      audio.playAlert(newAlert.severity)
    }
  })

  // Keyboard shortcuts for namespace control groups (using ~ for "all")
  document.addEventListener('keydown', (e) => {
    // Ignore if in input
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return
    }

    // Backtick for "all namespaces"
    if (e.key === '`' || e.key === '~') {
      useStore.getState().selectNamespace(null)
      return
    }

    // Number keys for namespace tabs (when no modifier)
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      const key = parseInt(e.key)
      if (key >= 1 && key <= 9) {
        const namespaces = useStore.getState().namespaces
        if (namespaces[key - 1]) {
          useStore.getState().selectNamespace(namespaces[key - 1])
        }
      }
    }
  })

  // Expose for debugging
  ;(window as any).kubestar = {
    store: useStore,
    audio,
    game,
  }

  console.log('✅ Kubestar ready')
  console.log('📖 Controls:')
  console.log('   - Click/drag to box select pods')
  console.log('   - Right-click drag to pan camera')
  console.log('   - Scroll to zoom')
  console.log('   - 1-9 to switch namespaces, ~ for all')
  console.log('   - Ctrl+1-9 to assign control groups')
  console.log('   - Space to center on selection')
  console.log('   - Q/W to scale selected deployment')
  console.log('   - R to restart selected deployment')
}

main().catch(console.error)
