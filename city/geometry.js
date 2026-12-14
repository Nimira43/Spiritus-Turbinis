// World geometry shared by traffic, the player and (later) the chase view.
// One grid cell = 100 world units between junction centres.

import { DIRECTIONS } from './streetGrid.js'

export const CELL = 100
export const ROAD_WIDTH = 28
export const LANE_OFFSET = 7 // lane centre, measured from the road centre
export const CLEARANCE = ROAD_WIDTH / 2 // stop line: this far back from the junction centre

// Britain drives on the left. Flip this and every lane swaps sides.
export const DRIVE_ON_LEFT = true

export function nodePosition(grid, id) {
  const { x, y } = grid.nodeXY(id)
  return { x: x * CELL, y: y * CELL }
}

// Unit vector pointing to the driver's left when heading in `dir` (screen y points down)
export function leftOf(dir) {
  const d = DIRECTIONS[dir]
  return { x: d.dy, y: -d.dx }
}

// Lane 0 is the near-side lane (the only lane on a two-way road); lane 1 is the
// offside lane, which only exists on one-way streets. Positive = to the driver's left.
export function laneOffset(lane) {
  const nearSide = DRIVE_ON_LEFT ? LANE_OFFSET : -LANE_OFFSET
  return lane === 0 ? nearSide : -nearSide
}

export function directionBetween(grid, from, to) {
  const a = grid.nodeXY(from)
  const b = grid.nodeXY(to)
  if (b.x > a.x) return 'E'
  if (b.x < a.x) return 'W'
  if (b.y > a.y) return 'S'
  return 'N'
}

export const axisOf = (dir) => (dir === 'N' || dir === 'S' ? 'ns' : 'ew')
