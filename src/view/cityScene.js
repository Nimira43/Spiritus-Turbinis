// The static 3D dressing of a city for the chase view, built once per city:
// road surfaces, road markings, building blocks, garages and traffic-light posts.

import { createRng, hashSeed } from '../core/rng.js'
import { DIRECTIONS } from '../city/streetGrid.js'
import { CELL, ROAD_WIDTH, CLEARANCE } from '../city/geometry.js'
import { CHASE_PALETTE } from './chasePalette.js'

const HALF = ROAD_WIDTH / 2
const PAVEMENT = 6
const SETBACK = HALF + PAVEMENT // road centre to building front
const ENTRY_LENGTH = CELL * 0.75

const ZEBRA_HALF = 3 // half the crossing's width along the road
const LAMP_SPACING = 0.5 // one lamp post per this fraction of each strip

const DASH_LENGTH = 6
const DASH_GAP = 8
const DASH_WIDTH = 0.8

export class CityScene {
  constructor(city) {
    this.city = city
    this.grid = city.grid
    this.rng = createRng(hashSeed(city.seed, city.index, 0x5ce7e))

    this.roads = [] // flat quads at ground level: { cx, cy, points }
    this.markings = []
    this.buildings = [] // axis-aligned boxes: { minX, maxX, minY, maxY, height, colour, windows }
    this.garages = []
    this.lightPosts = [] // { x, y, axis, light }
    this.zebraStripes = [] // flat quads
    this.posts = [] // street furniture: { x, y, parts: [{ half, z0, z1, colour }] }

    this.#buildRoads()
    this.#buildBuildings()
    this.#buildGarages()
    this.#buildLightPosts()
  }

  // Zebra crossings, Belisha beacons and lamp posts come from the pedestrian network
  addStreetFurniture(pedestrians) {
    this.zebraStripes = []
    this.posts = []

    for (const zebra of pedestrians.zebras) {
      // White bars running along the road, laid out across it
      for (let offset = -HALF + 1; offset + 2 <= HALF - 1; offset += 4) {
        if (zebra.axis === 'h') {
          this.#addRoad(zebra.x - ZEBRA_HALF, zebra.x + ZEBRA_HALF, zebra.y + offset, zebra.y + offset + 2, this.zebraStripes)
        } else {
          this.#addRoad(zebra.x + offset, zebra.x + offset + 2, zebra.y - ZEBRA_HALF, zebra.y + ZEBRA_HALF, this.zebraStripes)
        }
      }
      // A Belisha beacon on each kerb
      for (const side of [-1, 1]) {
        const out = HALF + 1.5
        const x = zebra.axis === 'h' ? zebra.x + side * (ZEBRA_HALF + 1) : zebra.x + side * out
        const y = zebra.axis === 'h' ? zebra.y + side * out : zebra.y + side * (ZEBRA_HALF + 1)
        this.posts.push({
          x,
          y,
          parts: [
            { half: 0.35, z0: 0, z1: 7, colour: CHASE_PALETTE.beaconPole },
            { half: 0.9, z0: 7, z1: 8.6, colour: CHASE_PALETTE.beaconGlobe }
          ]
        })
      }
    }

    // Lamp posts along the kerb of every road-side pavement strip, clear of crossings
    for (const segment of pedestrians.segments) {
      if (segment.edge === undefined) continue
      const edge = this.grid.edges[segment.edge]
      const towardsRoad = segment.side === 'N' || segment.side === 'W' ? 1 : -1
      for (let f = LAMP_SPACING / 2; f < 1; f += LAMP_SPACING) {
        if (segment.zebra && Math.abs(f - 0.5) < 0.15) continue
        const x = segment.a.x + (segment.b.x - segment.a.x) * f + (edge.axis === 'v' ? towardsRoad * 1.6 : 0)
        const y = segment.a.y + (segment.b.y - segment.a.y) * f + (edge.axis === 'h' ? towardsRoad * 1.6 : 0)
        this.posts.push({
          x,
          y,
          parts: [
            { half: 0.3, z0: 0, z1: 15, colour: CHASE_PALETTE.lampPost },
            { half: 1.0, z0: 15, z1: 15.8, colour: CHASE_PALETTE.lampHead }
          ]
        })
      }
    }
  }

  #addRoad(minX, maxX, minY, maxY, list = this.roads) {
    list.push({
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      points: [
        [minX, minY, 0],
        [maxX, minY, 0],
        [maxX, maxY, 0],
        [minX, maxY, 0]
      ]
    })
  }

  #buildRoads() {
    const { grid } = this

    for (const edge of grid.edges) {
      if (!edge.present) continue
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const x0 = a.x * CELL
      const y0 = a.y * CELL
      const x1 = b.x * CELL
      const y1 = b.y * CELL

      if (edge.axis === 'h') {
        this.#addRoad(x0, x1, y0 - HALF, y0 + HALF)
        // Centre-line dashes between the junctions
        for (let d = CLEARANCE + 2; d + DASH_LENGTH < CELL - CLEARANCE - 2; d += DASH_LENGTH + DASH_GAP) {
          this.#addRoad(x0 + d, x0 + d + DASH_LENGTH, y0 - DASH_WIDTH / 2, y0 + DASH_WIDTH / 2, this.markings)
        }
      } else {
        this.#addRoad(x0 - HALF, x0 + HALF, y0, y1)
        for (let d = CLEARANCE + 2; d + DASH_LENGTH < CELL - CLEARANCE - 2; d += DASH_LENGTH + DASH_GAP) {
          this.#addRoad(x0 - DASH_WIDTH / 2, x0 + DASH_WIDTH / 2, y0 + d, y0 + d + DASH_LENGTH, this.markings)
        }
      }
    }

    for (const id of grid.activeNodes()) {
      const { x, y } = grid.nodeXY(id)
      this.#addRoad(x * CELL - HALF, x * CELL + HALF, y * CELL - HALF, y * CELL + HALF)
    }

    for (const entry of this.city.entries) {
      const { x, y } = grid.nodeXY(entry.node)
      const d = DIRECTIONS[entry.dir]
      const cx = x * CELL
      const cy = y * CELL
      const ex = cx + d.dx * ENTRY_LENGTH
      const ey = cy + d.dy * ENTRY_LENGTH
      if (d.dx !== 0) this.#addRoad(Math.min(cx, ex), Math.max(cx, ex), cy - HALF, cy + HALF)
      else this.#addRoad(cx - HALF, cx + HALF, Math.min(cy, ey), Math.max(cy, ey))
    }
  }

  #addBuilding(minX, maxX, minY, maxY, windows = true) {
    const { buildingColours } = CHASE_PALETTE
    this.buildings.push({
      minX,
      maxX,
      minY,
      maxY,
      height: 28 + this.rng.int(0, 4) * 7,
      colour: this.rng.pick(buildingColours),
      windows
    })
  }

  #buildBuildings() {
    const { grid } = this
    const { width: w, height: h } = grid

    // One block between each square of roads, including a ring just outside the city
    for (let j = -1; j < h; j++) {
      for (let i = -1; i < w; i++) {
        this.#addBuilding(i * CELL + SETBACK, (i + 1) * CELL - SETBACK, j * CELL + SETBACK, (j + 1) * CELL - SETBACK)
      }
    }

    // Where a road is missing, the blocks either side join up
    for (const edge of grid.edges) {
      if (edge.present) continue
      const a = grid.nodeXY(edge.a)
      if (edge.axis === 'h') {
        this.#addBuilding(a.x * CELL + SETBACK, (a.x + 1) * CELL - SETBACK, a.y * CELL - SETBACK, a.y * CELL + SETBACK, false)
      } else {
        this.#addBuilding(a.x * CELL - SETBACK, a.x * CELL + SETBACK, a.y * CELL + SETBACK, (a.y + 1) * CELL - SETBACK, false)
      }
    }

    // And where a whole junction has gone, fill its square too
    for (let id = 0; id < grid.nodeCount; id++) {
      if (grid.isActive(id)) continue
      const { x, y } = grid.nodeXY(id)
      this.#addBuilding(x * CELL - SETBACK, x * CELL + SETBACK, y * CELL - SETBACK, y * CELL + SETBACK, false)
    }
  }

  #buildGarages() {
    const { grid } = this
    for (const garage of this.city.garages) {
      const edge = grid.edges[garage.edge]
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const mx = ((a.x + b.x) / 2) * CELL
      const my = ((a.y + b.y) / 2) * CELL
      const side = DIRECTIONS[garage.side]
      const near = HALF + 1
      const far = SETBACK + 2
      const along = 9

      if (edge.axis === 'h') {
        const y0 = my + side.dy * near
        const y1 = my + side.dy * far
        this.garages.push({ minX: mx - along, maxX: mx + along, minY: Math.min(y0, y1), maxY: Math.max(y0, y1), height: 9 })
      } else {
        const x0 = mx + side.dx * near
        const x1 = mx + side.dx * far
        this.garages.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minY: my - along, maxY: my + along, height: 9 })
      }
    }
  }

  // Four posts per lit junction, on the corner each approaching driver sees on their near side
  #buildLightPosts() {
    const reach = HALF + 2
    const corners = [
      [-1, 1, 'ns'],
      [1, -1, 'ns'],
      [-1, -1, 'ew'],
      [1, 1, 'ew']
    ]
    for (const light of this.city.lights) {
      const { x, y } = this.grid.nodeXY(light.node)
      for (const [sx, sy, axis] of corners) {
        this.lightPosts.push({ x: x * CELL + sx * reach, y: y * CELL + sy * reach, axis, light })
      }
    }
  }
}
