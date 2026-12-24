// The map screen (M), as in the original: the city's streets, small petrol pumps for
// garages, four dots for traffic lights at junctions, arrows on one-way streets, and
// flashing circles for your car and the smugglers. Drawn at 256x192.

import { CELL } from '../city/geometry.js'
import { rowName, columnName } from '../city/generator.js'
import { lightState } from '../city/trafficLights.js'
import { drawPixelText } from './pixelText.js'

const COLOURS = {
  background: '#000000',
  road: '#d4d4d4',
  oneWay: '#00c8c8',
  label: '#00c8c8',
  title: '#ffff40',
  pump: '#ffff40',
  lights: { green: '#20e020', amber: '#ffff40', red: '#ff2020' },
  lotus: '#40ff40',
  armoured: '#ff3030',
  delivery: '#4070ff',
  hit: '#ff40ff'
}

const AREA = { left: 18, top: 16, right: 250, bottom: 166 }

export function drawMap(g, game, time) {
  const { city, lotus, traffic, mission } = game
  const { grid } = city

  g.fillStyle = COLOURS.background
  g.fillRect(0, 0, 256, 192)
  drawPixelText(g, `MAP  CITY ${city.index + 1}  ${city.name}`, 128, 3, COLOURS.title, { align: 'center' })

  const cell = Math.floor(
    Math.min((AREA.right - AREA.left) / (grid.width - 1), (AREA.bottom - AREA.top) / (grid.height - 1))
  )
  const ox = Math.round(AREA.left + (AREA.right - AREA.left - cell * (grid.width - 1)) / 2)
  const oy = Math.round(AREA.top + (AREA.bottom - AREA.top - cell * (grid.height - 1)) / 2)
  const at = (wx, wy) => ({ x: ox + (wx / CELL) * cell, y: oy + (wy / CELL) * cell })
  const node = (id) => {
    const { x, y } = grid.nodeXY(id)
    return { x: ox + x * cell, y: oy + y * cell }
  }

  // Street names down the side and along the top (every other one if they're crowded)
  const step = cell < 14 ? 2 : 1
  for (let y = 0; y < grid.height; y += step) {
    drawPixelText(g, rowName(y).replace('E:', ''), ox - 4, oy + y * cell - 3, COLOURS.label, { align: 'right' })
  }
  for (let x = 0; x < grid.width; x += step) {
    drawPixelText(g, columnName(x).replace('N:', ''), ox + x * cell, AREA.bottom + 4, COLOURS.label, { align: 'center' })
  }

  // Streets
  g.strokeStyle = COLOURS.road
  g.lineWidth = 3
  g.lineCap = 'square'
  g.beginPath()
  for (const edge of grid.edges) {
    if (!edge.present) continue
    const a = node(edge.a)
    const b = node(edge.b)
    g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
  }
  g.stroke()

  // One-way arrows
  g.fillStyle = COLOURS.oneWay
  for (const edge of grid.edges) {
    if (!edge.present || !edge.oneWay) continue
    const a = node(edge.a)
    const b = node(edge.b)
    const [from, to] = edge.oneWay === 1 ? [a, b] : [b, a]
    const mx = Math.round((from.x + to.x) / 2)
    const my = Math.round((from.y + to.y) / 2)
    const dx = Math.sign(to.x - from.x)
    const dy = Math.sign(to.y - from.y)
    // A three-pixel arrowhead
    g.fillRect(mx + dx, my + dy, 1, 1)
    g.fillRect(mx - dy, my - dx, 1, 1)
    g.fillRect(mx + dy, my + dx, 1, 1)
  }

  // Traffic lights: four dots at the junction
  for (const light of city.lights) {
    const p = node(light.node)
    const state = lightState(light, time)
    for (const [dx, dy, axis] of [
      [-3, 3, 'ns'],
      [3, -3, 'ns'],
      [-3, -3, 'ew'],
      [3, 3, 'ew']
    ]) {
      g.fillStyle = COLOURS.lights[state[axis]]
      g.fillRect(Math.round(p.x + dx), Math.round(p.y + dy), 1, 1)
    }
  }

  // Garages: little petrol pumps
  g.fillStyle = COLOURS.pump
  for (const garage of city.garages) {
    const edge = grid.edges[garage.edge]
    const a = node(edge.a)
    const b = node(edge.b)
    const offset = garage.side === 'N' || garage.side === 'W' ? -4 : 4
    const x = Math.round((a.x + b.x) / 2 + (edge.axis === 'v' ? offset : 0))
    const y = Math.round((a.y + b.y) / 2 + (edge.axis === 'h' ? offset : 0))
    g.fillRect(x - 1, y - 2, 2, 4)
    g.fillRect(x + 1, y - 1, 1, 1)
  }

  // Flashing circles: you and the smugglers
  const flashOn = Math.floor(time * 3) % 2 === 0
  const circle = (wx, wy, colour, filled) => {
    const p = at(wx, wy)
    g.strokeStyle = colour
    g.fillStyle = colour
    g.lineWidth = 1
    g.beginPath()
    g.arc(Math.round(p.x) + 0.5, Math.round(p.y) + 0.5, 3, 0, Math.PI * 2)
    if (filled) g.fill()
    else g.stroke()
  }
  for (const car of mission.smugglers) {
    if (car.resolved) continue
    const pose = traffic.pose(car)
    circle(pose.x, pose.y, COLOURS[car.role], flashOn)
  }
  circle(lotus.x, lotus.y, COLOURS.lotus, !flashOn)

  // Key
  const keyY = 184
  let x = 6
  for (const [label, colour] of [
    ['LOTUS', COLOURS.lotus],
    ['ARMOURED', COLOURS.armoured],
    ['DRUG CAR', COLOURS.delivery],
    ['HIT CAR', COLOURS.hit]
  ]) {
    g.fillStyle = colour
    g.fillRect(x, keyY + 1, 4, 4)
    x += 7
    x += drawPixelText(g, label, x, keyY, '#d4d4d4') + 8
  }
  drawPixelText(g, 'M:BACK', 250, keyY, COLOURS.label, { align: 'right' })
}
