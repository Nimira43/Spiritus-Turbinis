// Top-down debug view of a generated city. Not part of the final game: it's here
// so the generator can be checked and tuned before anyone drives in the cities.

import { SPECTRUM } from '../core/palette.js'
import { DIRECTIONS } from '../city/streetGrid.js'
import { lightState } from '../city/trafficLights.js'
import { rowName, columnName, junctionName } from '../city/generator.js'
import { seedToCode } from '../city/seedStore.js'
import { CELL } from '../city/geometry.js'
import { CAR_LENGTH, CAR_WIDTH } from '../traffic/traffic.js'
import { LOTUS_LENGTH, LOTUS_WIDTH } from '../player/lotus.js'

const FOLLOW_CELL = 260 // screen pixels per city block when the camera follows the Lotus

const FONT = '12px "Courier New", monospace'
const SMALL_FONT = '11px "Courier New", monospace'

const LIGHT_COLOURS = {
  green: SPECTRUM.brightGreen,
  amber: SPECTRUM.brightYellow,
  red: SPECTRUM.brightRed
}

const MARGIN = { left: 80, top: 80, right: 40, bottom: 220 }

export class CityDebugView {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.city = null
    this.generationMs = 0
    this.showLabels = true
    this.mouse = null
    this.traffic = null
    this.game = null
    this.follow = true
    this.selectedId = null

    window.addEventListener('resize', () => this.resize())
    canvas.addEventListener('mousemove', (event) => {
      const rect = canvas.getBoundingClientRect()
      this.mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top }
    })
    canvas.addEventListener('mouseleave', () => (this.mouse = null))
    canvas.addEventListener('click', (event) => {
      const rect = canvas.getBoundingClientRect()
      this.#selectCarAt(event.clientX - rect.left, event.clientY - rect.top)
    })
    this.resize()
  }

  resize() {
    const ratio = window.devicePixelRatio || 1
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.canvas.width = Math.floor(this.width * ratio)
    this.canvas.height = Math.floor(this.height * ratio)
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  }

  setCity(city, generationMs) {
    this.city = city
    this.generationMs = generationMs
    this.selectedId = null
  }

  setGame(game) {
    this.game = game
    this.traffic = game.traffic
  }

  toggleFollow() {
    this.follow = !this.follow
  }

  #toScreen(layout, point) {
    const scale = layout.cell / CELL
    return { px: layout.ox + point.x * scale, py: layout.oy + point.y * scale }
  }

  #selectCarAt(mx, my) {
    if (!this.traffic || !this.city) return
    const layout = this.#layout()
    let best = null
    let bestDistance = 14
    for (const car of this.traffic.cars) {
      const { px, py } = this.#toScreen(layout, this.traffic.pose(car))
      const distance = Math.hypot(px - mx, py - my)
      if (distance < bestDistance) {
        bestDistance = distance
        best = car
      }
    }
    this.selectedId = best ? best.id : null
  }

  toggleLabels() {
    this.showLabels = !this.showLabels
  }

  #layout() {
    if (this.follow && this.game) {
      // Camera centred on the Lotus, zoomed in
      const scale = FOLLOW_CELL / CELL
      const viewH = this.height - MARGIN.bottom
      return {
        cell: FOLLOW_CELL,
        ox: this.width / 2 - this.game.lotus.x * scale,
        oy: viewH / 2 - this.game.lotus.y * scale,
        road: FOLLOW_CELL * 0.28
      }
    }

    const { width: w, height: h } = this.city
    const availableW = this.width - MARGIN.left - MARGIN.right
    const availableH = this.height - MARGIN.top - MARGIN.bottom
    // Leave room for the entrance stubs that poke out past the city edge
    const cell = Math.max(10, Math.min(availableW / (w - 1 + 1.8), availableH / (h - 1 + 1.8)))
    const ox = MARGIN.left + (availableW - cell * (w - 1)) / 2
    const oy = MARGIN.top + (availableH - cell * (h - 1)) / 2
    return { cell, ox, oy, road: Math.max(4, cell * 0.28) }
  }

  render(time, { confirmingNew, paused, fast }) {
    const { ctx } = this
    // The chase view shares this canvas and resets the transform, so set it every frame
    const ratio = window.devicePixelRatio || 1
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.imageSmoothingEnabled = true
    ctx.fillStyle = SPECTRUM.black
    ctx.fillRect(0, 0, this.width, this.height)
    if (!this.city) return

    const layout = this.#layout()
    const at = (x, y) => ({ px: layout.ox + x * layout.cell, py: layout.oy + y * layout.cell })

    if (this.showLabels && !this.follow) this.#drawLabels(layout, at)
    this.#drawEntries(layout, at)
    this.#drawRoads(layout, at)
    this.#drawHideouts(layout, at)
    this.#drawCentre(layout, at)
    this.#drawDeadEnds(layout, at)
    this.#drawGarages(layout, at)
    this.#drawLights(layout, at, time)
    this.#drawZebras(layout)
    this.#drawTraffic(layout)
    this.#drawPedestrians(layout)
    this.#drawLotus(layout)
    const hovered = this.#drawHover(layout, at)

    // Panel and title sit on solid black, since the follow camera draws the city right under them
    ctx.fillStyle = SPECTRUM.black
    ctx.fillRect(0, this.height - MARGIN.bottom + 10, this.width, MARGIN.bottom)
    ctx.fillRect(0, 0, this.width, 36)
    this.#drawTitle()
    this.#drawPanel(hovered, { paused, fast })
    if (confirmingNew) this.#drawConfirm()
  }

  #drawTitle() {
    const { ctx } = this
    ctx.font = 'bold 14px "Courier New", monospace'
    ctx.fillStyle = SPECTRUM.brightYellow
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('SPIRITUS TURBINIS', 16, 14)
    ctx.font = SMALL_FONT
    ctx.fillStyle = SPECTRUM.cyan
    ctx.fillText(`DEBUG VIEW - CAMERA: ${this.follow ? 'FOLLOW LOTUS' : 'WHOLE CITY'} (C)`, 190, 16)
  }

  #drawLabels(layout, at) {
    const { ctx, city } = this
    ctx.font = SMALL_FONT
    ctx.fillStyle = SPECTRUM.white
    ctx.textBaseline = 'middle'

    ctx.textAlign = 'right'
    for (let y = 0; y < city.height; y++) {
      const { px, py } = at(0, y)
      ctx.fillText(rowName(y), px - layout.cell * 0.85 - 8, py)
    }

    ctx.textAlign = 'center'
    for (let x = 0; x < city.width; x++) {
      const { px, py } = at(x, 0)
      ctx.fillText(columnName(x), px, py - layout.cell * 0.85 - 10)
    }
  }

  #drawRoads(layout, at) {
    const { ctx, city } = this
    const { grid } = city

    ctx.lineCap = 'butt'
    for (const edge of grid.edges) {
      if (!edge.present) continue
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const p = at(a.x, a.y)
      const q = at(b.x, b.y)

      ctx.strokeStyle = edge.oneWay ? SPECTRUM.cyan : SPECTRUM.white
      ctx.lineWidth = layout.road
      ctx.beginPath()
      ctx.moveTo(p.px, p.py)
      ctx.lineTo(q.px, q.py)
      ctx.stroke()
    }

    // Square junction pads so road ends meet cleanly
    ctx.fillStyle = SPECTRUM.white
    for (const id of grid.activeNodes()) {
      const { x, y } = grid.nodeXY(id)
      const { px, py } = at(x, y)
      ctx.fillRect(px - layout.road / 2, py - layout.road / 2, layout.road, layout.road)
    }

    // One-way arrows
    for (const edge of grid.edges) {
      if (!edge.present || !edge.oneWay) continue
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const p = at(a.x, a.y)
      const q = at(b.x, b.y)
      const angle =
        edge.axis === 'h' ? (edge.oneWay === 1 ? 0 : Math.PI) : edge.oneWay === 1 ? Math.PI / 2 : -Math.PI / 2
      drawChevron(ctx, (p.px + q.px) / 2, (p.py + q.py) / 2, angle, layout.road * 0.6, SPECTRUM.black)
    }
  }

  #drawEntries(layout, at) {
    const { ctx, city } = this
    for (const entry of city.entries) {
      const { x, y } = city.grid.nodeXY(entry.node)
      const d = DIRECTIONS[entry.dir]
      const p = at(x, y)
      const length = layout.cell * 0.75
      const ex = p.px + d.dx * length
      const ey = p.py + d.dy * length

      ctx.strokeStyle = SPECTRUM.white
      ctx.lineWidth = layout.road
      ctx.beginPath()
      ctx.moveTo(p.px, p.py)
      ctx.lineTo(ex, ey)
      ctx.stroke()

      const angle = Math.atan2(d.dy, d.dx)
      drawChevron(ctx, ex - d.dx * layout.road * 0.4, ey - d.dy * layout.road * 0.4, angle, layout.road * 0.7, SPECTRUM.green)
      drawChevron(ctx, ex - d.dx * layout.road * 1.2, ey - d.dy * layout.road * 1.2, angle + Math.PI, layout.road * 0.7, SPECTRUM.green)
    }
  }

  #drawCentre(layout, at) {
    const { ctx, city } = this
    const { x, y } = city.grid.nodeXY(city.centre)
    const { px, py } = at(x, y)
    ctx.strokeStyle = SPECTRUM.brightRed
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(px, py, layout.road * 1.6, 0, Math.PI * 2)
    ctx.stroke()
  }

  #drawHideouts(layout, at) {
    const { ctx, city } = this
    const size = layout.road * 2.2
    for (const hideout of city.hideouts) {
      const { x, y } = city.grid.nodeXY(hideout.node)
      const { px, py } = at(x, y)
      ctx.fillStyle = SPECTRUM.blue
      ctx.fillRect(px - size / 2, py - size / 2, size, size)
      ctx.strokeStyle = SPECTRUM.brightBlue
      ctx.lineWidth = 2
      ctx.strokeRect(px - size / 2, py - size / 2, size, size)
    }
  }

  #drawDeadEnds(layout, at) {
    const { ctx, city } = this
    ctx.fillStyle = SPECTRUM.red
    for (const id of city.deadEnds) {
      const { x, y } = city.grid.nodeXY(id)
      const { px, py } = at(x, y)
      ctx.beginPath()
      ctx.arc(px, py, layout.road * 0.38, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  #drawGarages(layout, at) {
    const { ctx, city } = this
    const { grid } = city
    const w = Math.max(5, layout.road * 0.7)
    const h = Math.max(8, layout.road * 1.1)

    for (const garage of city.garages) {
      const edge = grid.edges[garage.edge]
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const p = at((a.x + b.x) / 2, (a.y + b.y) / 2)
      const side = DIRECTIONS[garage.side]
      const offset = layout.road * 0.5 + h * 0.75
      const cx = p.px + side.dx * offset
      const cy = p.py + side.dy * offset

      // A little petrol pump, as on the original's map
      ctx.fillStyle = SPECTRUM.brightYellow
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h)
      ctx.fillStyle = SPECTRUM.black
      ctx.fillRect(cx - w / 2 + w * 0.2, cy - h / 2 + h * 0.15, w * 0.6, h * 0.3)
      ctx.fillStyle = SPECTRUM.brightYellow
      ctx.fillRect(cx + w / 2, cy - h * 0.25, Math.max(2, w * 0.25), h * 0.5)
    }
  }

  #drawLights(layout, at, time) {
    const { ctx, city } = this
    const reach = layout.road * 0.78
    const radius = Math.max(2, layout.road * 0.2)

    for (const light of city.lights) {
      const state = lightState(light, time)
      const { x, y } = city.grid.nodeXY(light.node)
      const { px, py } = at(x, y)
      // Four dots per junction, like the original map. Each sits on the corner a driver
      // sees on their near side as they arrive: south-west/north-east for north–south
      // traffic, north-west/south-east for east–west traffic.
      const dots = [
        [-reach, reach, state.ns],
        [reach, -reach, state.ns],
        [-reach, -reach, state.ew],
        [reach, reach, state.ew]
      ]
      for (const [dx, dy, colour] of dots) {
        ctx.fillStyle = LIGHT_COLOURS[colour]
        ctx.beginPath()
        ctx.arc(px + dx, py + dy, radius, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  #drawTraffic(layout) {
    if (!this.traffic) return
    const { ctx } = this
    const scale = layout.cell / CELL
    const length = Math.max(4, CAR_LENGTH * scale)
    const width = Math.max(2.5, CAR_WIDTH * scale)

    for (const car of this.traffic.cars) {
      const pose = this.traffic.pose(car)
      const { px, py } = this.#toScreen(layout, pose)
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(pose.angle)
      // Innocent cars are black, as in the original; smugglers are coloured
      const roleColours = { delivery: SPECTRUM.brightBlue, armoured: SPECTRUM.brightRed, hit: SPECTRUM.brightMagenta }
      ctx.fillStyle = car.wreck ? '#555555' : roleColours[car.role] ?? SPECTRUM.black
      ctx.fillRect(-length / 2, -width / 2, length, width)
      // A sliver of windscreen so you can see which way it's facing
      ctx.fillStyle = SPECTRUM.blue
      ctx.fillRect(length * 0.08, -width * 0.32, length * 0.16, width * 0.64)
      if (car.id === this.selectedId) {
        ctx.strokeStyle = SPECTRUM.brightMagenta
        ctx.lineWidth = 2
        ctx.strokeRect(-length / 2 - 3, -width / 2 - 3, length + 6, width + 6)
      }
      ctx.restore()
    }
  }

  #drawZebras(layout) {
    if (!this.game) return
    const { ctx } = this
    const scale = layout.cell / CELL
    for (const zebra of this.game.pedestrians.zebras) {
      const { px, py } = this.#toScreen(layout, zebra)
      const along = 6 * scale
      const across = 28 * scale
      ctx.fillStyle = zebra.busy ? SPECTRUM.brightYellow : SPECTRUM.brightWhite
      if (zebra.axis === 'h') ctx.fillRect(px - along / 2, py - across / 2, along, across)
      else ctx.fillRect(px - across / 2, py - along / 2, across, along)
      ctx.strokeStyle = SPECTRUM.black
      ctx.lineWidth = 1
      if (zebra.axis === 'h') ctx.strokeRect(px - along / 2, py - across / 2, along, across)
      else ctx.strokeRect(px - across / 2, py - along / 2, across, along)
    }
  }

  #drawPedestrians(layout) {
    if (!this.game) return
    const { ctx } = this
    const { pedestrians } = this.game
    const radius = Math.max(1.5, (layout.cell / CELL) * 1.2)
    for (const person of pedestrians.people) {
      const { px, py } = this.#toScreen(layout, pedestrians.pose(person))
      ctx.fillStyle = person.state === 'walk' ? SPECTRUM.brightMagenta : SPECTRUM.brightCyan
      ctx.beginPath()
      ctx.arc(px, py, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  #drawLotus(layout) {
    if (!this.game) return
    const { ctx } = this
    const lotus = this.game.lotus
    const scale = layout.cell / CELL
    const length = Math.max(6, LOTUS_LENGTH * scale)
    const width = Math.max(3.5, LOTUS_WIDTH * scale)
    const { px, py } = this.#toScreen(layout, lotus)

    ctx.save()
    ctx.translate(px, py)
    ctx.rotate(lotus.angle)
    ctx.fillStyle = SPECTRUM.brightGreen
    ctx.fillRect(-length / 2, -width / 2, length, width)
    ctx.strokeStyle = SPECTRUM.black
    ctx.lineWidth = Math.max(1, scale * 0.6)
    ctx.strokeRect(-length / 2, -width / 2, length, width)
    // Windscreen
    ctx.fillStyle = SPECTRUM.black
    ctx.fillRect(length * 0.05, -width * 0.32, length * 0.18, width * 0.64)
    // Reversing lights
    if (lotus.reversing) {
      ctx.fillStyle = SPECTRUM.brightWhite
      const dot = Math.max(1.5, width * 0.18)
      ctx.fillRect(-length / 2 - dot, -width * 0.4, dot, dot)
      ctx.fillRect(-length / 2 - dot, width * 0.4 - dot, dot, dot)
    }
    // Flash a red outline when pressed against something
    if (lotus.touching) {
      ctx.strokeStyle = SPECTRUM.brightRed
      ctx.lineWidth = 2
      ctx.strokeRect(-length / 2 - 3, -width / 2 - 3, length + 6, width + 6)
    }
    ctx.restore()
  }

  #drawHover(layout, at) {
    if (!this.mouse) return null
    const { ctx, city } = this
    const x = Math.round((this.mouse.x - layout.ox) / layout.cell)
    const y = Math.round((this.mouse.y - layout.oy) / layout.cell)
    if (x < 0 || y < 0 || x >= city.width || y >= city.height) return null

    const id = city.grid.nodeId(x, y)
    if (!city.grid.isActive(id)) return null

    const { px, py } = at(x, y)
    ctx.strokeStyle = SPECTRUM.brightMagenta
    ctx.lineWidth = 2
    ctx.strokeRect(px - layout.road * 1.4, py - layout.road * 1.4, layout.road * 2.8, layout.road * 2.8)
    return id
  }

  #drawPanel(hoveredId, { paused, fast }) {
    const { ctx, city } = this
    const { grid } = city
    const top = this.height - MARGIN.bottom + 28
    const line = 20

    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.font = FONT

    ctx.fillStyle = SPECTRUM.brightYellow
    const attempts = city.attempts === 1 ? '1 attempt' : `${city.attempts} attempts`
    ctx.fillText(
      `CITY ${city.index + 1} OF 4: ${city.name.toUpperCase()}    SEED ${seedToCode(city.seed)}    ` +
        `${city.width}x${city.height} GRID    GENERATED IN ${this.generationMs.toFixed(1)}MS (${attempts})`,
      16,
      top
    )

    const oneWayStreets = city.streets.filter((street) => street.oneWay).length
    const roads = grid.edges.filter((edge) => edge.present).length
    ctx.fillStyle = SPECTRUM.white
    ctx.fillText(
      `JUNCTIONS ${grid.activeNodes().length}   ROAD SEGMENTS ${roads}   ONE-WAY STREETS ${oneWayStreets}   ` +
        `DEAD ENDS ${city.deadEnds.length}   LIGHTS ${city.lights.length}   GARAGES ${city.garages.length}`,
      16,
      top + line
    )

    if (hoveredId !== null) {
      ctx.fillStyle = SPECTRUM.brightMagenta
      ctx.fillText(describeJunction(city, hoveredId), 16, top + line * 2)
    } else {
      this.#drawLegend(16, top + line * 2)
    }

    if (this.traffic) {
      const speedLabel = paused ? 'PAUSED' : fast ? 'SPEED X4' : 'SPEED X1'
      ctx.fillStyle = SPECTRUM.brightGreen
      ctx.fillText(
        `TRAFFIC ${this.traffic.count} CARS    ${speedLabel}    CLOCK ${formatClock(this.traffic.time)}    ` +
          `GRIDLOCKS CLEARED ${this.traffic.unjams}`,
        16,
        top + line * 3
      )

      const selected = this.traffic.cars.find((car) => car.id === this.selectedId)
      ctx.fillStyle = SPECTRUM.brightMagenta
      ctx.fillText(selected ? describeCar(this.city, selected) : 'CLICK A CAR TO TRACK IT', 16, top + line * 4)
    }

    if (this.game) {
      const { lotus, stats, roadMap } = this.game
      const gear = lotus.reversing ? 'REVERSE' : lotus.swing ? 'SWINGING' : 'DRIVE'
      const lane = lotus.laneSide === 1 ? 'NEAR SIDE' : 'OFFSIDE'
      ctx.fillStyle = SPECTRUM.brightGreen
      ctx.fillText(
        `LOTUS  ${String(lotus.mph).padStart(3)} MPH  ${gear.padEnd(8)}  HEADING ${lotus.heading}  ` +
          `ON ${roadMap.describe(lotus.x, lotus.y)}  LANE ${lane}    ` +
          `KERB ${stats.kerbHits}  CARS ${stats.carsHit}  REDS ${stats.redsRun}  ` +
          `PEDESTRIANS ${stats.pedestriansHit}  CROSSINGS ${stats.zebrasIgnored}  PENALTY ${this.game.penalty}`,
        16,
        top + line * 5
      )
    }

    ctx.fillStyle = SPECTRUM.cyan
    ctx.fillText(
      'DRIVE: Q ACCELERATE   A BRAKE (HOLD TO REVERSE)   O/P CHANGE LANE   HOLD SPACE + O/P SWING ROUND   ENTER RESTART',
      16,
      top + line * 6
    )
    ctx.fillText(
      'DEBUG: 1-4 CITY   R REROLL   N NEW CITIES   C CAMERA   L LABELS   H HOLD   F FAST   + / - TRAFFIC',
      16,
      top + line * 7
    )
  }

  #drawLegend(x, y) {
    const { ctx } = this
    const items = [
      [SPECTRUM.cyan, 'ONE-WAY'],
      [SPECTRUM.red, 'DEAD END'],
      [SPECTRUM.brightRed, 'MEETING POINT'],
      [SPECTRUM.brightBlue, 'HIDEOUT'],
      [SPECTRUM.brightYellow, 'GARAGE'],
      [SPECTRUM.green, 'CITY ENTRANCE'],
      [SPECTRUM.brightGreen, 'LIGHTS']
    ]
    let cursor = x
    for (const [colour, label] of items) {
      ctx.fillStyle = colour
      ctx.fillRect(cursor, y + 2, 10, 10)
      ctx.fillStyle = SPECTRUM.white
      ctx.fillText(label, cursor + 15, y)
      cursor += 15 + ctx.measureText(label).width + 22
    }
  }

  #drawConfirm() {
    const { ctx } = this
    const w = 520
    const h = 110
    const x = (this.width - w) / 2
    const y = (this.height - h) / 2

    ctx.fillStyle = SPECTRUM.black
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = SPECTRUM.brightRed
    ctx.lineWidth = 3
    ctx.strokeRect(x, y, w, h)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'top'
    ctx.font = 'bold 14px "Courier New", monospace'
    ctx.fillStyle = SPECTRUM.brightYellow
    ctx.fillText('GENERATE FOUR NEW CITIES?', this.width / 2, y + 20)
    ctx.font = FONT
    ctx.fillStyle = SPECTRUM.white
    ctx.fillText('THE CURRENT FOUR WILL BE LOST.', this.width / 2, y + 46)
    ctx.fillStyle = SPECTRUM.brightCyan
    ctx.fillText('Y - YES      N - NO', this.width / 2, y + 74)
  }
}

function describeJunction(city, id) {
  const { grid } = city
  const tags = []
  if (id === city.centre) tags.push('MEETING POINT')
  if (city.deadEnds.includes(id)) tags.push('DEAD END')
  if (city.hideouts.some((hideout) => hideout.node === id)) tags.push('HIDEOUT')
  if (city.lights.some((light) => light.node === id)) tags.push('LIGHTS')
  const entry = city.entries.find((e) => e.node === id)
  if (entry) tags.push(`CITY ENTRANCE (${entry.dir})`)

  const exits = grid.exits(id).length
  const roads = grid.degree(id)
  const extra = tags.length ? `   ${tags.join(', ')}` : ''
  return `JUNCTION ${junctionName(grid, id)}   ROADS ${roads}   LEGAL EXITS ${exits}${extra}`
}

function describeCar(city, car) {
  const { grid } = city
  const speed = `SPEED ${Math.round(car.speed)}`
  if (car.state === 'junction') {
    return `CAR ${car.id}   CROSSING ${junctionName(grid, car.turn.node)}   ${car.turn.kind.toUpperCase()}   ${speed}`
  }
  const lane = car.edge.oneWay ? `   LANE ${car.lane + 1} (ONE-WAY)` : ''
  const next = car.plan.kind === 'uturn' ? 'TURN ROUND' : car.plan.kind.toUpperCase()
  const status = car.speed < 0.5 ? '   WAITING' : ''
  return `CAR ${car.id}   HEADING ${car.dir} TO ${junctionName(grid, car.to)}   NEXT: ${next}${lane}   ${speed}${status}`
}

function formatClock(seconds) {
  const minutes = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

function drawChevron(ctx, x, y, angle, size, colour) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = colour
  ctx.beginPath()
  ctx.moveTo(size * 0.6, 0)
  ctx.lineTo(-size * 0.4, -size * 0.55)
  ctx.lineTo(-size * 0.1, 0)
  ctx.lineTo(-size * 0.4, size * 0.55)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}
