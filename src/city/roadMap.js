// Answers "is this point on the road?" for the player's car, plus a few
// questions about where a point is in the city (which junction, which street).

import { DIRECTIONS } from './streetGrid.js'
import { CELL, ROAD_WIDTH } from './geometry.js'
import { rowName, columnName, junctionName } from './generator.js'

const HALF = ROAD_WIDTH / 2
const ENTRY_LENGTH = CELL * 0.75 // how far the entrance stubs stick out past the city edge

export class RoadMap {
  constructor(city) {
    this.city = city
    this.grid = city.grid
    this.entryStubs = city.entries.map((entry) => {
      const { x, y } = this.grid.nodeXY(entry.node)
      const d = DIRECTIONS[entry.dir]
      const cx = x * CELL
      const cy = y * CELL
      const ex = cx + d.dx * ENTRY_LENGTH
      const ey = cy + d.dy * ENTRY_LENGTH
      return {
        minX: Math.min(cx, ex) - (d.dx === 0 ? HALF : 0),
        maxX: Math.max(cx, ex) + (d.dx === 0 ? HALF : 0),
        minY: Math.min(cy, ey) - (d.dy === 0 ? HALF : 0),
        maxY: Math.max(cy, ey) + (d.dy === 0 ? HALF : 0)
      }
    })
  }

  isOnRoad(px, py) {
    const { grid } = this
    const gx = px / CELL
    const gy = py / CELL

    // Junction pad (covers dead-end tips too)
    const jx = Math.round(gx)
    const jy = Math.round(gy)
    if (this.#inside(jx, jy) && Math.abs(px - jx * CELL) <= HALF && Math.abs(py - jy * CELL) <= HALF) {
      if (grid.isActive(grid.nodeId(jx, jy))) return true
    }

    // East–west road segment
    if (this.#inside(Math.floor(gx), jy) && Math.abs(py - jy * CELL) <= HALF) {
      const edge = grid.edgeAt(Math.floor(gx), jy, 'E')
      if (edge && edge.present) return true
    }

    // North–south road segment
    if (this.#inside(jx, Math.floor(gy)) && Math.abs(px - jx * CELL) <= HALF) {
      const edge = grid.edgeAt(jx, Math.floor(gy), 'S')
      if (edge && edge.present) return true
    }

    return this.entryStubs.some(
      (stub) => px >= stub.minX && px <= stub.maxX && py >= stub.minY && py <= stub.maxY
    )
  }

  // The junction whose box contains this point, or null
  junctionAt(px, py) {
    const jx = Math.round(px / CELL)
    const jy = Math.round(py / CELL)
    if (!this.#inside(jx, jy)) return null
    if (Math.abs(px - jx * CELL) > HALF || Math.abs(py - jy * CELL) > HALF) return null
    const id = this.grid.nodeId(jx, jy)
    return this.grid.isActive(id) ? id : null
  }

  // A readable location, e.g. "E:5" or "JUNCTION E:5 / N:7"
  describe(px, py) {
    const junction = this.junctionAt(px, py)
    if (junction !== null) return `JUNCTION ${junctionName(this.grid, junction)}`
    const jx = Math.round(px / CELL)
    const jy = Math.round(py / CELL)
    if (Math.abs(py - jy * CELL) <= HALF) return rowName(jy)
    if (Math.abs(px - jx * CELL) <= HALF) return columnName(jx)
    return 'OFF ROAD'
  }

  #inside(x, y) {
    return x >= 0 && y >= 0 && x < this.grid.width && y < this.grid.height
  }
}
