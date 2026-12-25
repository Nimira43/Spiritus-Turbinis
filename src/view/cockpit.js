// The cockpit overlay, in the style of the original: windscreen pillars, a cyan
// dashboard with a rev counter and speedometer, warning lamps, a steering wheel that
// turns as you swing round, and the PENALTY / SCORE line with the compass view below.
// Everything is in 256x192 screen pixels.

import { CHASE_PALETTE } from './chasePalette.js'
import { drawPixelText } from './pixelText.js'

const C = CHASE_PALETTE.cockpit

export const COCKPIT_VIEW_BOTTOM = 176 // the street shows above this line (behind the dash)

const WHEEL_X = 128
const WHEEL_Y = 166
const WHEEL_RADIUS = 50
const WHEEL_THICKNESS = 7
const MAX_WHEEL_TURN = 1.6 // radians at full lock

const VIEW_NAMES = { N: 'NORTH VIEW', E: 'EAST VIEW', S: 'SOUTH VIEW', W: 'WEST VIEW' }

export function drawCockpit(g, game, wheelTurn) {
  const { lotus, message, traffic } = game

  drawFrame(g)
  drawDash(g)

  // Dials sit inside the top of the wheel, as in the original
  const revs = revFraction(Math.abs(lotus.speed))
  drawDial(g, 108, 140, 15, revs, 8)
  drawDial(g, 148, 140, 15, Math.min(1, lotus.mph / 180), 10)
  drawPixelText(g, 'RPM', 108, 151, C.dialMarks, { align: 'center', size: 6 })
  drawPixelText(g, lotus.reversing ? 'REV' : 'MPH', 148, 151, C.dialMarks, { align: 'center', size: 6 })

  // Left panel: fuel gauge (E to F), low-fuel lamp and hit warning
  // Right panel: temperature gauge (C to H), engine-fault lamp, and reverse/drive
  const flash = Math.floor(traffic.time * 4) % 2 === 0
  drawGauge(g, 36, 'F', 'E', lotus.fuel, lotus.fuel < 0.15 ? C.lamps.red : C.lamps.green)
  drawLamp(g, 22, 136, lotus.fuel < 0.15 && flash ? C.lamps.red : C.lamps.off)
  drawLamp(g, 22, 154, lotus.touching ? C.lamps.red : C.lamps.off)
  const tempColour = lotus.temperature >= 0.8 ? C.lamps.red : lotus.temperature > 0.6 ? C.lamps.amber : C.lamps.green
  drawGauge(g, 210, 'H', 'C', lotus.temperature, tempColour)
  const faultLamp = lotus.engine === 'seized' ? C.lamps.red : lotus.engine === 'fault' && flash ? C.lamps.red : C.lamps.off
  drawLamp(g, 234, 136, faultLamp)
  drawLamp(g, 234, 154, lotus.reversing ? C.lamps.magenta : C.lamps.green)

  // Cars left, as little Lotus shapes stacked on the dash beside the left panel
  for (let i = 0; i < game.carsLeft; i++) {
    g.fillStyle = C.detail
    g.fillRect(60, 132 + i * 8, 9, 5)
    g.fillStyle = '#f0f0f0'
    g.fillRect(61, 133 + i * 8, 7, 3)
  }

  drawSteeringWheel(g, wheelTurn * MAX_WHEEL_TURN)

  // Bottom strip
  g.fillStyle = '#000000'
  g.fillRect(0, COCKPIT_VIEW_BOTTOM, 256, 192 - COCKPIT_VIEW_BOTTOM)
  const penalty = game.penalty
  drawPixelText(g, `PENALTY ${pad(penalty)}   SCORE ${pad(game.score)}`, 128, 176, C.penalty, { align: 'center' })

  const active = message && message.until > traffic.time
  const line = active ? message.text : lotus.swing ? 'TURNING' : VIEW_NAMES[lotus.heading]
  const colour = active && message.alert ? CHASE_PALETTE.dashboard.alert : C.view
  drawPixelText(g, line, 128, 184, colour, { align: 'center' })
}

function pad(value) {
  return String(Math.min(999999, value)).padStart(6, '0')
}

// A pretend rev counter: revs climb through each of five gears as speed builds
export function revFraction(speed) {
  const gears = [0, 35, 70, 105, 145, 210]
  for (let i = 1; i < gears.length; i++) {
    if (speed <= gears[i]) {
      const within = (speed - gears[i - 1]) / (gears[i] - gears[i - 1])
      return 0.15 + within * 0.75
    }
  }
  return 0.9
}

function drawFrame(g) {
  g.fillStyle = C.frame
  // Roof band and the two windscreen pillars
  g.fillRect(0, 0, 256, 5)
  g.beginPath()
  g.moveTo(0, 0)
  g.lineTo(16, 0)
  g.lineTo(5, 122)
  g.lineTo(0, 122)
  g.closePath()
  g.fill()
  g.beginPath()
  g.moveTo(256, 0)
  g.lineTo(240, 0)
  g.lineTo(251, 122)
  g.lineTo(256, 122)
  g.closePath()
  g.fill()
  g.fillStyle = C.detail
  g.fillRect(0, 5, 256, 1)
}

function drawDash(g) {
  // Main dash moulding, with a raised cowl over the instruments
  g.fillStyle = C.dash
  g.beginPath()
  g.moveTo(0, 124)
  g.lineTo(70, 122)
  g.quadraticCurveTo(128, 104, 186, 122)
  g.lineTo(256, 124)
  g.lineTo(256, COCKPIT_VIEW_BOTTOM)
  g.lineTo(0, COCKPIT_VIEW_BOTTOM)
  g.closePath()
  g.fill()

  g.strokeStyle = C.detail
  g.lineWidth = 1
  g.stroke()

  // Instrument binnacle and side panels
  g.fillStyle = C.dashDark
  roundRect(g, 86, 122, 84, 38, 6)
  g.fill()
  g.stroke()
  roundRect(g, 12, 128, 40, 40, 4)
  g.fill()
  g.stroke()
  roundRect(g, 204, 128, 40, 40, 4)
  g.fill()
  g.stroke()
}

function drawDial(g, x, y, radius, fraction, ticks) {
  const start = Math.PI * 0.75
  const sweep = Math.PI * 1.5

  g.fillStyle = C.dialFace
  g.beginPath()
  g.arc(x, y, radius, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = C.dash
  g.lineWidth = 1
  g.stroke()

  g.strokeStyle = C.dialMarks
  for (let i = 0; i <= ticks; i++) {
    const a = start + (sweep * i) / ticks
    g.beginPath()
    g.moveTo(x + Math.cos(a) * (radius - 3), y + Math.sin(a) * (radius - 3))
    g.lineTo(x + Math.cos(a) * (radius - 1), y + Math.sin(a) * (radius - 1))
    g.stroke()
  }

  const a = start + sweep * fraction
  g.strokeStyle = C.needle
  g.lineWidth = 1.5
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x + Math.cos(a) * (radius - 3), y + Math.sin(a) * (radius - 3))
  g.stroke()
  g.lineWidth = 1
}

// A vertical bar gauge in a side panel, with its end letters beside it
function drawGauge(g, x, topLabel, bottomLabel, fraction, colour) {
  const top = 132
  const height = 32
  g.fillStyle = C.detail
  g.fillRect(x - 1, top - 1, 7, height + 2)
  const filled = Math.round(height * Math.max(0, Math.min(1, fraction)))
  g.fillStyle = colour
  g.fillRect(x, top + height - filled, 5, filled)
  drawPixelText(g, topLabel, x + 8, top - 1, C.dialMarks)
  drawPixelText(g, bottomLabel, x + 8, top + height - 6, C.dialMarks)
}

function drawLamp(g, x, y, colour) {
  g.fillStyle = C.detail
  g.fillRect(x - 6, y - 6, 12, 12)
  g.fillStyle = colour
  g.fillRect(x - 4, y - 4, 8, 8)
}

function drawSteeringWheel(g, angle) {
  g.save()
  g.translate(WHEEL_X, WHEEL_Y)
  g.rotate(angle)

  // Rim
  g.strokeStyle = C.wheel
  g.lineWidth = WHEEL_THICKNESS
  g.beginPath()
  g.arc(0, 0, WHEEL_RADIUS, 0, Math.PI * 2)
  g.stroke()
  g.strokeStyle = C.wheelHighlight
  g.lineWidth = 1
  g.beginPath()
  g.arc(0, 0, WHEEL_RADIUS - 2, Math.PI * 1.15, Math.PI * 1.45)
  g.stroke()

  // Three spokes and the boss
  g.strokeStyle = C.wheel
  g.lineWidth = 6
  for (const a of [Math.PI, 0, Math.PI / 2]) {
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(Math.cos(a) * WHEEL_RADIUS, Math.sin(a) * WHEEL_RADIUS)
    g.stroke()
  }
  g.fillStyle = C.wheel
  g.beginPath()
  g.arc(0, 0, 14, 0, Math.PI * 2)
  g.fill()
  // A marker at the top of the rim, so you can see the wheel turn
  g.fillStyle = C.wheelHighlight
  g.fillRect(-2, -WHEEL_RADIUS - 3, 4, 6)

  g.restore()
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.lineTo(x + w - r, y)
  g.quadraticCurveTo(x + w, y, x + w, y + r)
  g.lineTo(x + w, y + h - r)
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  g.lineTo(x + r, y + h)
  g.quadraticCurveTo(x, y + h, x, y + h - r)
  g.lineTo(x, y + r)
  g.quadraticCurveTo(x, y, x + r, y)
  g.closePath()
}
