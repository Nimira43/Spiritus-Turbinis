// All the game's sound, generated in the browser (no sound files), in the spirit of the
// Spectrum's beeper: square waves and bursts of noise.
//
// Browsers only allow sound after the player presses a key or clicks, so `unlock()` is
// called from the first key press.

export class Sound {
  constructor() {
    this.ctx = null
    this.enabled = true
    this.engine = null
    this.tape = null
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext
    if (!AudioContext) return
    this.ctx = new AudioContext()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.enabled ? 1 : 0
    this.master.connect(this.ctx.destination)
    this.noise = this.#makeNoise()
  }

  toggle() {
    this.enabled = !this.enabled
    if (this.master) this.master.gain.setTargetAtTime(this.enabled ? 1 : 0, this.ctx.currentTime, 0.02)
    return this.enabled
  }

  // --- the engine ----------------------------------------------------------

  // revs: 0..1; running: false when stalled, seized or out of fuel; misfire: power cut
  setEngine({ revs, running, misfire = false, volume = 1 }) {
    if (!this.ctx) return
    if (!this.engine) {
      const osc = this.ctx.createOscillator()
      osc.type = 'square'
      const filter = this.ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 700
      const gain = this.ctx.createGain()
      gain.gain.value = 0
      osc.connect(filter).connect(gain).connect(this.master)
      osc.start()
      this.engine = { osc, filter, gain }
    }
    const now = this.ctx.currentTime
    const level = running && !misfire ? 0.03 * volume : 0
    this.engine.gain.gain.setTargetAtTime(level, now, 0.03)
    this.engine.osc.frequency.setTargetAtTime(38 + revs * 150, now, 0.05)
    this.engine.filter.frequency.setTargetAtTime(400 + revs * 900, now, 0.05)
  }

  stopEngine() {
    if (this.engine) this.engine.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03)
  }

  // --- effects ---------------------------------------------------------------

  play(name) {
    if (!this.ctx) return
    switch (name) {
      case 'shot':
        return this.#noiseBurst({ duration: 0.07, gain: 0.25, filter: 'highpass', frequency: 1500 })
      case 'bang':
        return this.#noiseBurst({ duration: 0.3, gain: 0.45, filter: 'lowpass', frequency: 1800 })
      case 'crash':
        this.#noiseBurst({ duration: 0.35, gain: 0.4, filter: 'lowpass', frequency: 600 })
        return this.#beep(60, 0.2, 0.15)
      case 'alert':
        this.#beep(440, 0.06, 0.08)
        this.#beep(440, 0.06, 0.08, 0.1)
        return this.#beep(440, 0.06, 0.08, 0.2)
      case 'chime':
        this.#beep(880, 0.07, 0.07)
        return this.#beep(1320, 0.1, 0.07, 0.09)
      case 'key':
        return this.#beep(1600, 0.012, 0.05)
      case 'refuel':
        return this.#beep(2000, 0.02, 0.03)
      case 'gameOver':
        this.#beep(440, 0.2, 0.1)
        this.#beep(330, 0.2, 0.1, 0.25)
        return this.#beep(220, 0.5, 0.1, 0.5)
      default:
    }
  }

  // --- the tape loading noise --------------------------------------------------

  // 'pilot' (the steady leader tone), 'data' (the warbling bits), or null for silence
  setTape(kind) {
    if (!this.ctx) return
    if (this.tape) {
      this.tape.stop()
      this.tape = null
    }
    if (!kind) return
    const source = this.ctx.createBufferSource()
    source.buffer = kind === 'pilot' ? this.#pilotBuffer() : this.#dataBuffer()
    source.loop = true
    const gain = this.ctx.createGain()
    gain.gain.value = 0.06
    source.connect(gain).connect(this.master)
    source.start()
    this.tape = source
  }

  // A square wave at the Spectrum's pilot-tone pitch
  #pilotBuffer() {
    if (this.pilot) return this.pilot
    const rate = this.ctx.sampleRate
    const cycle = rate / 807
    const length = Math.round(cycle * 200)
    const buffer = this.ctx.createBuffer(1, length, rate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = i % cycle < cycle / 2 ? 1 : -1
    this.pilot = buffer
    return buffer
  }

  // Random bits: a zero is one fast cycle, a one is a cycle twice as long
  #dataBuffer() {
    if (this.data) return this.data
    const rate = this.ctx.sampleRate
    const length = rate * 2
    const buffer = this.ctx.createBuffer(1, length, rate)
    const out = buffer.getChannelData(0)
    let i = 0
    while (i < length) {
      const cycle = Math.round(rate / (Math.random() < 0.5 ? 2047 : 1023))
      for (let j = 0; j < cycle && i < length; j++, i++) out[i] = j < cycle / 2 ? 1 : -1
    }
    this.data = buffer
    return buffer
  }

  // --- building blocks -----------------------------------------------------------

  #beep(frequency, duration, gain, delay = 0) {
    const start = this.ctx.currentTime + delay
    const osc = this.ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = frequency
    const level = this.ctx.createGain()
    level.gain.setValueAtTime(gain, start)
    level.gain.setValueAtTime(0, start + duration)
    osc.connect(level).connect(this.master)
    osc.start(start)
    osc.stop(start + duration + 0.02)
  }

  #noiseBurst({ duration, gain, filter, frequency }) {
    const start = this.ctx.currentTime
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const shape = this.ctx.createBiquadFilter()
    shape.type = filter
    shape.frequency.value = frequency
    const level = this.ctx.createGain()
    level.gain.setValueAtTime(gain, start)
    level.gain.exponentialRampToValueAtTime(0.001, start + duration)
    source.connect(shape).connect(level).connect(this.master)
    source.start(start)
    source.stop(start + duration + 0.02)
  }

  #makeNoise() {
    const length = this.ctx.sampleRate
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    return buffer
  }
}
