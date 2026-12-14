import { createRng, hashSeed } from '../core/rng.js'
import { CITY_CONFIGS } from './cityConfig.js'
import { makeCityName } from './cityNames.js'
import { StreetGrid, DIRECTIONS } from './streetGrid.js'
import { LIGHT_CYCLE } from './trafficLights.js'

const MAX_ATTEMPTS = 60

// Street names in the original's style: east–west streets are "E:n", north–south are "N:n"
export const rowName = (y) => `E:${y + 1}`
export const columnName = (x) => `N:${x + 1}`

export function junctionName(grid, id) {
  const { x, y } = grid.nodeXY(id)
  return `${rowName(y)} / ${columnName(x)}`
}

// Builds a city from its seed. Same seed + same city index = same city, every time.
// If an attempt fails validation, the next attempt is derived from the seed, so the
// result is still fully deterministic.
export function generateCity(seed, cityIndex) {
  const config = CITY_CONFIGS[cityIndex]

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const rng = createRng(hashSeed(seed, cityIndex, attempt))
    const city = tryGenerate(rng, config)
    if (city) {
      city.seed = seed
      city.index = cityIndex
      city.attempts = attempt + 1
      city.name = makeCityName(createRng(hashSeed(seed, cityIndex, 0xc17e)))
      return city
    }
  }

  throw new Error(`Could not generate city ${cityIndex + 1} from seed ${seed}`)
}

function tryGenerate(rng, config) {
  const grid = new StreetGrid(config.width, config.height)

  thinOutRoads(rng, grid, config)
  if (!addDeadEnds(rng, grid, config)) return null

  const centre = findCentre(grid)
  if (centre === null) return null

  const deadEnds = grid.deadEnds()
  const entries = chooseEntries(rng, grid, deadEnds)
  if (!entries) return null

  const streets = buildStreets(grid)
  const protectedNodes = new Set([...deadEnds, ...entries.map((entry) => entry.node)])
  assignOneWayStreets(rng, grid, streets, protectedNodes, config)

  const lights = placeLights(rng, grid, centre, config)
  const garages = placeGarages(rng, grid, config)
  if (!garages) return null

  const hideouts = placeHideouts(rng, grid, centre, entries, deadEnds, config)
  if (!hideouts) return null

  // Final safety net: nothing above should break these, but a city that fails them is unplayable
  if (!grid.isConnected() || !grid.isStronglyConnected()) return null

  return {
    width: config.width,
    height: config.height,
    level: config.level,
    grid,
    streets,
    centre,
    entries,
    deadEnds,
    lights,
    garages,
    hideouts
  }
}

// 1. Start from a full grid and remove roads at random, never splitting the city in two
function thinOutRoads(rng, grid, config) {
  for (const edge of rng.shuffle(grid.edges)) {
    if (!rng.chance(config.removeChance)) continue

    edge.present = false
    const keepsJunctions =
      config.allowVanishingJunctions || (grid.degree(edge.a) > 0 && grid.degree(edge.b) > 0)
    const ok = keepsJunctions && grid.isConnected() && grid.deadEnds().length <= config.maxDeadEnds
    if (!ok) edge.present = true
  }
}

// 2. Make sure there are enough dead ends: chasing a car into one makes it surrender
function addDeadEnds(rng, grid, config) {
  let count = grid.deadEnds().length
  const candidates = rng.shuffle(grid.activeNodes())

  for (const id of candidates) {
    if (count >= config.minDeadEnds) break
    if (grid.degree(id) !== 2) continue

    const road = rng.pick(grid.roadsFrom(id))
    // The junction at the other end must stay a proper junction
    if (grid.degree(road.id) <= 2) continue

    road.edge.present = false
    if (!grid.isConnected()) {
      road.edge.present = true
      continue
    }
    count = grid.deadEnds().length
  }

  // A near-full grid has few degree-2 junctions, so also turn busier junctions into
  // cul-de-sacs: keep one road, cut the rest (only where the neighbours can spare a road)
  for (const id of rng.shuffle(grid.activeNodes())) {
    if (count >= config.minDeadEnds) break
    const roads = grid.roadsFrom(id)
    if (roads.length < 3) continue

    const [, ...cut] = rng.shuffle(roads)
    if (cut.some((road) => grid.degree(road.id) < 3)) continue

    cut.forEach((road) => (road.edge.present = false))
    if (grid.isConnected() && grid.deadEnds().length <= config.maxDeadEnds) {
      count = grid.deadEnds().length
    } else {
      cut.forEach((road) => (road.edge.present = true))
    }
  }

  return count >= config.minDeadEnds
}

// 3. The meeting point: the busiest junction nearest the middle of the city
function findCentre(grid) {
  const midX = (grid.width - 1) / 2
  const midY = (grid.height - 1) / 2
  let best = null
  let bestDistance = Infinity

  for (const id of grid.activeNodes()) {
    if (grid.degree(id) < 3) continue
    const { x, y } = grid.nodeXY(id)
    const distance = Math.hypot(x - midX, y - midY)
    if (distance < bestDistance) {
      bestDistance = distance
      best = id
    }
  }
  return best
}

// 4. One way in/out of the city on each side, for smugglers arriving and escaping
function chooseEntries(rng, grid, deadEnds) {
  const deadEndSet = new Set(deadEnds)
  const { width: w, height: h } = grid
  const sides = [
    { dir: 'N', nodes: range(1, w - 2).map((x) => grid.nodeId(x, 0)) },
    { dir: 'E', nodes: range(1, h - 2).map((y) => grid.nodeId(w - 1, y)) },
    { dir: 'S', nodes: range(1, w - 2).map((x) => grid.nodeId(x, h - 1)) },
    { dir: 'W', nodes: range(1, h - 2).map((y) => grid.nodeId(0, y)) }
  ]

  const entries = []
  for (const side of sides) {
    const candidates = side.nodes.filter((id) => grid.degree(id) >= 2 && !deadEndSet.has(id))
    if (!candidates.length) return null
    entries.push({ node: rng.pick(candidates), dir: side.dir })
  }
  return entries
}

// 5. Group road segments into named streets: each unbroken straight run is one street
function buildStreets(grid) {
  const streets = []

  const addRun = (axis, index, edges) => {
    if (!edges.length) return
    const street = {
      id: streets.length,
      axis,
      index,
      name: axis === 'h' ? rowName(index) : columnName(index),
      edges,
      oneWay: 0
    }
    edges.forEach((edge) => (edge.streetId = street.id))
    streets.push(street)
  }

  for (let y = 0; y < grid.height; y++) {
    let run = []
    for (let x = 0; x < grid.width - 1; x++) {
      const edge = grid.edgeAt(x, y, 'E')
      if (edge.present) run.push(edge)
      else {
        addRun('h', y, run)
        run = []
      }
    }
    addRun('h', y, run)
  }

  for (let x = 0; x < grid.width; x++) {
    let run = []
    for (let y = 0; y < grid.height - 1; y++) {
      const edge = grid.edgeAt(x, y, 'S')
      if (edge.present) run.push(edge)
      else {
        addRun('v', x, run)
        run = []
      }
    }
    addRun('v', x, run)
  }

  return streets
}

// 6. Make some streets one-way, one at a time, undoing any that would trap a driver
function assignOneWayStreets(rng, grid, streets, protectedNodes, config) {
  for (const street of rng.shuffle(streets)) {
    if (street.edges.length < 2) continue
    if (!rng.chance(config.oneWayChance)) continue
    // Dead ends and city entrances must stay two-way, or you could drive in and never out
    if (street.edges.some((edge) => protectedNodes.has(edge.a) || protectedNodes.has(edge.b))) continue

    const direction = rng.chance(0.5) ? 1 : -1
    street.edges.forEach((edge) => (edge.oneWay = direction))

    if (grid.isStronglyConnected()) street.oneWay = direction
    else street.edges.forEach((edge) => (edge.oneWay = 0))
  }
}

// 7. Traffic lights at some of the busier junctions (always at the meeting point)
function placeLights(rng, grid, centre, config) {
  const lights = []
  for (const id of grid.activeNodes()) {
    if (grid.degree(id) < 3) continue
    if (id === centre || rng.chance(config.lightChance)) {
      lights.push({ node: id, offset: rng.next() * LIGHT_CYCLE })
    }
  }
  return lights
}

// 8. Garages for fuel and repairs, spread across the city, on one side of a road
function placeGarages(rng, grid, config) {
  const roads = grid.edges.filter((edge) => edge.present)
  const chosen = spreadPick(rng, roads, config.garageCount, (edge) => edgeMidpoint(grid, edge))
  if (!chosen) return null

  return chosen.map((edge) => ({
    edge: edge.index,
    side: edge.axis === 'h' ? rng.pick(['N', 'S']) : rng.pick(['E', 'W'])
  }))
}

// 9. Hideouts: far from the meeting point, so there's time for a chase
function placeHideouts(rng, grid, centre, entries, deadEnds, config) {
  const distances = grid.distancesFrom(centre)
  const maxDistance = Math.max(...distances.values())
  const excluded = new Set([centre, ...deadEnds, ...entries.map((entry) => entry.node)])

  const candidates = [...distances.entries()]
    .filter(([id, distance]) => !excluded.has(id) && distance >= maxDistance * config.hideoutMinFraction)
    .map(([id]) => id)

  const chosen = spreadPick(rng, candidates, 4, (id) => grid.nodeXY(id))
  return chosen ? chosen.map((node) => ({ node })) : null
}

// Picks `count` items spread out across the map (farthest-point sampling with a little jitter)
function spreadPick(rng, items, count, positionOf) {
  if (items.length < count) return null
  const pool = rng.shuffle(items)
  const chosen = [pool[0]]

  while (chosen.length < count) {
    let best = null
    let bestScore = -1
    for (const item of pool) {
      if (chosen.includes(item)) continue
      const p = positionOf(item)
      const nearest = Math.min(...chosen.map((c) => distance(p, positionOf(c))))
      const score = nearest * (0.75 + rng.next() * 0.5)
      if (score > bestScore) {
        bestScore = score
        best = item
      }
    }
    chosen.push(best)
  }
  return chosen
}

function edgeMidpoint(grid, edge) {
  const d = edge.axis === 'h' ? DIRECTIONS.E : DIRECTIONS.S
  return { x: edge.x + d.dx / 2, y: edge.y + d.dy / 2 }
}

function distance(p, q) {
  return Math.hypot(p.x - q.x, p.y - q.y)
}

function range(from, to) {
  const values = []
  for (let i = from; i <= to; i++) values.push(i)
  return values
}
