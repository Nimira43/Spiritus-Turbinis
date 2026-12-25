// The Spectrum start-up: the copyright screen, then you type LOAD "" yourself (J gives
// LOAD in one key press, as on the real keyboard), then the tape loads. Red and cyan
// pilot-tone stripes, then the blue and yellow flicker of data in the border. The
// picture arrives a pixel-row at a time in the Spectrum's own odd order (the screen is
// stored in thirds, so rows fill in eights), then the colours wash in block by block.
// Escape skips it all; Space or Enter skips the loading once it's running.

import { SPECTRUM } from '../core/palette.js'
import { drawPixelText } from '../view/pixelText.js'
import { presentScreen } from '../view/presentScreen.js'
import { makeLoadingPicture } from './loadingPicture.js'

const PAPER = SPECTRUM.white
const INK = SPECTRUM.black

// The tape, as a timeline in seconds: border style, tape sound, and what's loading
const TAPE = [
  { until: 2.0, border: 'pilot', sound: 'pilot' },
  { until: 2.4, border: 'data', sound: 'data', loads: 'header' },
  { until: 3.0, border: 'paper', sound: null },
  { until: 4.6, border: 'pilot', sound: 'pilot' },
  { until: 10.6, border: 'data', sound: 'data', loads: 'bitmap' },
  { until: 11.8, border: 'data', sound: 'data', loads: 'colour' },
  { until: 12.4, border: 'paper', sound: null },
  { until: 13.6, border: 'pilot', sound: 'pilot' },
  { until: 16.6, border: 'data', sound: 'data' }
]

export class Intro {
  constructor(canvas, sound) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.sound = sound
    this.screen = document.createElement('canvas')
    this.screen.width = 256
    this.screen.height = 192
    this.g = this.screen.getContext('2d')
    this.picture = makeLoadingPicture()
    this.phase = 'boot'
    this.time = 0
    this.typed = ''
    this.idle = 0
    this.error = null
    this.done = false
    this.tapeStage = -1
  }

  // Returns true when a key was used here
  onKey(event) {
    const key = event.key
    if (key === 'Escape') return this.#finish()

    if (this.phase === 'loading') {
      if (key === ' ' || key === 'Enter') this.#finish()
      return true
    }
    if (this.phase !== 'prompt') return true

    this.idle = 0
    this.error = null
    if (key === 'Enter') {
      if (/^LOAD\s*""\s*$/i.test(this.typed.trim())) {
        this.phase = 'loading'
        this.time = 0
      } else if (this.typed.length) {
        // As the real machine would say
        this.error = { text: 'C NONSENSE IN BASIC, 0:1', until: this.time + 2.5 }
        this.typed = ''
      }
    } else if (key === 'Backspace') {
      this.typed = this.typed.slice(0, -1)
    } else if (this.typed === '' && (key === 'j' || key === 'J')) {
      this.typed = 'LOAD ' // the J key's keyword
    } else if (key.length === 1 && /[A-Za-z0-9 "]/.test(key) && this.typed.length < 30) {
      this.typed += key.toUpperCase()
    } else {
      return true
    }
    this.sound.play('key')
    return true
  }

  #finish() {
    this.sound.setTape(null)
    this.done = true
    return true
  }

  update(dt) {
    this.time += dt
    if (this.phase === 'boot' && this.time > 1.6) {
      this.phase = 'prompt'
      this.time = 0
    } else if (this.phase === 'prompt') {
      this.idle += dt
    } else if (this.phase === 'loading') {
      const stage = TAPE.findIndex((s) => this.time < s.until)
      if (stage === -1) return this.#finish()
      if (stage !== this.tapeStage) {
        this.tapeStage = stage
        this.sound.setTape(TAPE[stage].sound)
      }
    }
  }

  render() {
    const { g } = this
    let border = PAPER

    if (this.phase === 'boot') {
      g.fillStyle = PAPER
      g.fillRect(0, 0, 256, 192)
      drawPixelText(g, '(C) 1982 SINCLAIR RESEARCH LTD', 2, 184, INK)
    } else if (this.phase === 'prompt') {
      g.fillStyle = PAPER
      g.fillRect(0, 0, 256, 192)
      // The flashing cursor: K before anything's typed (keyword mode), L after
      const on = Math.floor(this.time / 0.32) % 2 === 0
      const text = this.typed
      const x = 2 + drawPixelText(g, text, 2, 184, INK) + (text ? 1 : 0)
      g.fillStyle = on ? INK : PAPER
      g.fillRect(x, 183, 7, 9)
      drawPixelText(g, text ? 'L' : 'K', x + 1, 184, on ? PAPER : INK)
      if (this.error && this.time < this.error.until) drawPixelText(g, this.error.text, 2, 174, INK)
      if (this.idle > 6) drawPixelText(g, 'TYPE  LOAD ""  THEN PRESS ENTER', 128, 4, SPECTRUM.blue, { align: 'center' })
    } else if (this.phase === 'loading') {
      border = this.#drawLoading()
    }

    presentScreen(this.ctx, this.canvas, this.screen, this.#borderPainter(border))
  }

  #drawLoading() {
    const { g, picture, time } = this
    const stage = TAPE.find((s) => time < s.until) ?? TAPE[TAPE.length - 1]

    // Before the picture: blank paper, then the header's "Program:" line
    g.fillStyle = PAPER
    g.fillRect(0, 0, 256, 192)
    if (time >= TAPE[1].until) drawPixelText(g, 'PROGRAM: SPIRITUS', 2, 2, INK)

    // The bitmap arrives in the Spectrum's screen order: thirds, then row-in-character
    const bitmapStart = TAPE[3].until
    const bitmapEnd = TAPE[4].until
    const bitmapRows = Math.floor(192 * clamp((time - bitmapStart) / (bitmapEnd - bitmapStart)))
    for (let n = 0; n < bitmapRows; n++) {
      const third = Math.floor(n / 64)
      const line = Math.floor((n % 64) / 8) // which pixel row within the characters
      const row = n % 8 // which character row
      const y = third * 64 + row * 8 + line
      g.drawImage(picture.bitmap, 0, y, 256, 1, 0, y, 256, 1)
    }

    // Then the colours, one 8x8 block at a time, row by row
    const colourStart = TAPE[4].until
    const colourEnd = TAPE[5].until
    const blocks = Math.floor(768 * clamp((time - colourStart) / (colourEnd - colourStart)))
    for (let b = 0; b < blocks; b++) {
      const x = (b % 32) * 8
      const y = Math.floor(b / 32) * 8
      g.drawImage(picture.colour, x, y, 8, 8, x, y, 8, 8)
    }
    return stage.border
  }

  // The border: plain paper, wide red/cyan pilot stripes, or thin flickering data stripes
  #borderPainter(kind) {
    if (kind !== 'pilot' && kind !== 'data') return kind
    return (ctx, rect, canvas) => {
      const unit = Math.max(2, Math.round(rect.scale))
      let y = -Math.floor(Math.random() * unit * 8)
      let flip = Math.random() < 0.5
      while (y < canvas.height) {
        const band = kind === 'pilot' ? unit * 7 : unit * (1 + Math.floor(Math.random() * 3))
        ctx.fillStyle = kind === 'pilot' ? (flip ? SPECTRUM.red : SPECTRUM.cyan) : flip ? SPECTRUM.blue : SPECTRUM.yellow
        ctx.fillRect(0, y, canvas.width, band)
        y += band
        flip = !flip
      }
    }
  }
}

function clamp(value) {
  return Math.max(0, Math.min(1, value))
}
