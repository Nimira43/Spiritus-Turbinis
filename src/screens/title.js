// The title screen: choose one of your four cities to play (Continue: the cities are
// kept between visits), or N for four brand-new ones. Also the view and sound options,
// and the controls.

import { SPECTRUM } from '../core/palette.js'
import { drawPixelText } from '../view/pixelText.js'
import { presentScreen } from '../view/presentScreen.js'

const DIFFICULTY = [
  ['EASY', SPECTRUM.brightGreen],
  ['MEDIUM', SPECTRUM.brightYellow],
  ['HARD', SPECTRUM.brightMagenta],
  ['VERY HARD', SPECTRUM.brightRed]
]

export class Title {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.screen = document.createElement('canvas')
    this.screen.width = 256
    this.screen.height = 192
    this.g = this.screen.getContext('2d')
  }

  render({ cityNames, cockpit, soundOn, confirmingNew, time, lastScore }) {
    const { g } = this
    g.fillStyle = SPECTRUM.black
    g.fillRect(0, 0, 256, 192)

    for (const [text, y] of [
      ['SPIRITUS', 5],
      ['TURBINIS', 29]
    ]) {
      drawPixelText(g, text, 130, y + 2, SPECTRUM.red, { size: 24, align: 'center' })
      drawPixelText(g, text, 128, y, SPECTRUM.brightYellow, { size: 24, align: 'center' })
    }
    drawPixelText(g, 'A TRIBUTE TO TURBO ESPRIT', 128, 55, SPECTRUM.brightCyan, { align: 'center' })
    drawPixelText(g, 'DURELL SOFTWARE 1986', 128, 64, SPECTRUM.cyan, { align: 'center' })

    drawPixelText(g, 'CHOOSE A CITY', 128, 78, SPECTRUM.brightWhite, { align: 'center' })
    cityNames.forEach((name, i) => {
      const y = 89 + i * 9
      const [level, colour] = DIFFICULTY[i]
      drawPixelText(g, `${i + 1}`, 40, y, SPECTRUM.brightWhite)
      drawPixelText(g, name, 56, y, colour)
      drawPixelText(g, level, 216, y, colour, { align: 'right' })
    })

    drawPixelText(g, 'N  NEW CITIES', 40, 128, SPECTRUM.white)
    drawPixelText(g, `I  VIEW: ${cockpit ? 'COCKPIT' : 'BEHIND THE CAR'}`, 40, 137, SPECTRUM.white)
    drawPixelText(g, `S  SOUND: ${soundOn ? 'ON' : 'OFF'}`, 40, 146, SPECTRUM.white)

    drawPixelText(g, 'Q/A SPEED  O/P LANE  SPACE+O/P TURN', 128, 158, SPECTRUM.cyan, { align: 'center' })
    drawPixelText(g, 'SPACE FIRE  M MAP  R RESET  H HOLD', 128, 167, SPECTRUM.cyan, { align: 'center' })

    if (lastScore !== null) {
      drawPixelText(g, `LAST SCORE ${lastScore}`, 216, 146, SPECTRUM.brightWhite, { align: 'right' })
    }

    if (Math.floor(time * 2) % 2 === 0) {
      drawPixelText(g, 'PRESS 1-4 TO START', 128, 181, SPECTRUM.brightYellow, { align: 'center' })
    }

    if (confirmingNew) {
      g.fillStyle = SPECTRUM.black
      g.fillRect(36, 84, 184, 40)
      g.strokeStyle = SPECTRUM.brightRed
      g.strokeRect(36.5, 84.5, 183, 39)
      drawPixelText(g, 'FOUR NEW CITIES?', 128, 92, SPECTRUM.brightYellow, { align: 'center' })
      drawPixelText(g, 'THE CURRENT ONES WILL BE LOST', 128, 102, SPECTRUM.white, { align: 'center' })
      drawPixelText(g, 'Y - YES    N - NO', 128, 112, SPECTRUM.brightCyan, { align: 'center' })
    }

    presentScreen(this.ctx, this.canvas, this.screen, SPECTRUM.black)
  }
}
