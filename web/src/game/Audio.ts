// Audio system for Kubestar
// Generates sounds procedurally using Web Audio API (no external files needed)

class AudioSystem {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private enabled = true

  init() {
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
      this.masterGain = this.ctx.createGain()
      this.masterGain.gain.value = 0.3
      this.masterGain.connect(this.ctx.destination)
    } catch {
      console.warn('Web Audio API not available')
    }
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
  }

  setVolume(volume: number) {
    if (this.masterGain) {
      this.masterGain.gain.value = Math.max(0, Math.min(1, volume))
    }
  }

  // "Your base is under attack" style alert
  playAlert(severity: 'critical' | 'warning' | 'info') {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime

    // Different patterns for different severities
    if (severity === 'critical') {
      // Urgent double-beep
      this.playTone(880, now, 0.1, 'square')
      this.playTone(880, now + 0.15, 0.1, 'square')
      this.playTone(660, now + 0.35, 0.15, 'square')
    } else if (severity === 'warning') {
      // Single warning tone
      this.playTone(440, now, 0.2, 'triangle')
    } else {
      // Soft info blip
      this.playTone(330, now, 0.1, 'sine')
    }
  }

  // Pod spawn sound (like unit complete)
  playSpawn() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime

    // Rising tone
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()

    osc.type = 'sine'
    osc.frequency.setValueAtTime(200, now)
    osc.frequency.exponentialRampToValueAtTime(400, now + 0.1)

    gain.gain.setValueAtTime(0.2, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15)

    osc.connect(gain)
    gain.connect(this.masterGain)

    osc.start(now)
    osc.stop(now + 0.15)
  }

  // Pod death sound
  playDeath() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime

    // Falling tone with noise
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()

    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(300, now)
    osc.frequency.exponentialRampToValueAtTime(50, now + 0.2)

    gain.gain.setValueAtTime(0.15, now)
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2)

    osc.connect(gain)
    gain.connect(this.masterGain)

    osc.start(now)
    osc.stop(now + 0.2)
  }

  // Selection click
  playSelect() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime
    this.playTone(600, now, 0.05, 'sine', 0.1)
  }

  // Command acknowledged
  playCommand() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime
    this.playTone(800, now, 0.03, 'sine', 0.1)
    this.playTone(1000, now + 0.04, 0.03, 'sine', 0.1)
  }

  // Scale up sound (building production)
  playScaleUp() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime

    // Ascending arpeggio
    this.playTone(330, now, 0.08, 'triangle', 0.15)
    this.playTone(415, now + 0.08, 0.08, 'triangle', 0.15)
    this.playTone(523, now + 0.16, 0.12, 'triangle', 0.15)
  }

  // Scale down sound
  playScaleDown() {
    if (!this.ctx || !this.masterGain || !this.enabled) return

    const now = this.ctx.currentTime

    // Descending
    this.playTone(523, now, 0.08, 'triangle', 0.15)
    this.playTone(415, now + 0.08, 0.08, 'triangle', 0.15)
    this.playTone(330, now + 0.16, 0.12, 'triangle', 0.15)
  }

  private playTone(
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType,
    volume = 0.2
  ) {
    if (!this.ctx || !this.masterGain) return

    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()

    osc.type = type
    osc.frequency.value = freq

    gain.gain.setValueAtTime(volume, startTime)
    gain.gain.exponentialRampToValueAtTime(0.01, startTime + duration)

    osc.connect(gain)
    gain.connect(this.masterGain)

    osc.start(startTime)
    osc.stop(startTime + duration)
  }
}

// Singleton
export const audio = new AudioSystem()

// Initialize on first user interaction
document.addEventListener(
  'click',
  () => {
    audio.init()
  },
  { once: true }
)

document.addEventListener(
  'keydown',
  () => {
    audio.init()
  },
  { once: true }
)
