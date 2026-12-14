// A city is a grid of junctions joined by road segments (edges).
// Edge endpoint `a` is always the west/north junction, `b` the east/south one.
// oneWay: 0 = two-way, 1 = a → b (eastbound/southbound), -1 = b → a

export const DIRECTIONS = {
  N: { dx: 0, dy: -1, opposite: 'S' },
  E: { dx: 1, dy: 0, opposite: 'W' },
  S: { dx: 0, dy: 1, opposite: 'N' },
  W: { dx: -1, dy: 0, opposite: 'E' }
}

export const DIRECTION_KEYS = ['N', 'E', 'S', 'W']

export function canTraverse(edge, fromId) {
  if (edge.oneWay === 0) return true
  return edge.oneWay === 1 ? fromId === edge.a : fromId === edge.b
}

export class StreetGrid {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.edges = []
    this.horizontal = []
    this.vertical = []

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width - 1; x++) {
        this.horizontal.push(this.#makeEdge('h', x, y, this.nodeId(x, y), this.nodeId(x + 1, y)))
      }
    }
    for (let y = 0; y < height - 1; y++) {
      for (let x = 0; x < width; x++) {
        this.vertical.push(this.#makeEdge('v', x, y, this.nodeId(x, y), this.nodeId(x, y + 1)))
      }
    }
  }

  #makeEdge(axis, x, y, a, b) {
    const edge = { index: this.edges.length, axis, x, y, a, b, present: true, oneWay: 0, streetId: -1 }
    this.edges.push(edge)
    return edge
  }

  nodeId(x, y) {
    return y * this.width + x
  }

  nodeXY(id) {
    return { x: id % this.width, y: Math.floor(id / this.width) }
  }

  get nodeCount() {
    return this.width * this.height
  }

  // The edge leaving junction (x, y) in a direction, whether or not it is present
  edgeAt(x, y, dir) {
    const { width: w, height: h } = this
    switch (dir) {
      case 'E':
        return x < w - 1 ? this.horizontal[y * (w - 1) + x] : null
      case 'W':
        return x > 0 ? this.horizontal[y * (w - 1) + x - 1] : null
      case 'S':
        return y < h - 1 ? this.vertical[y * w + x] : null
      case 'N':
        return y > 0 ? this.vertical[(y - 1) * w + x] : null
      default:
        return null
    }
  }

  roadAt(x, y, dir) {
    const edge = this.edgeAt(x, y, dir)
    return edge && edge.present ? edge : null
  }

  // All present roads at a junction: [{ dir, edge, id }] where id is the neighbouring junction
  roadsFrom(id) {
    const { x, y } = this.nodeXY(id)
    const roads = []
    for (const dir of DIRECTION_KEYS) {
      const edge = this.roadAt(x, y, dir)
      if (edge) {
        const d = DIRECTIONS[dir]
        roads.push({ dir, edge, id: this.nodeId(x + d.dx, y + d.dy) })
      }
    }
    return roads
  }

  degree(id) {
    return this.roadsFrom(id).length
  }

  isActive(id) {
    return this.degree(id) > 0
  }

  activeNodes() {
    const nodes = []
    for (let id = 0; id < this.nodeCount; id++) {
      if (this.isActive(id)) nodes.push(id)
    }
    return nodes
  }

  deadEnds() {
    return this.activeNodes().filter((id) => this.degree(id) === 1)
  }

  // Where you can legally drive to from this junction
  exits(id) {
    return this.roadsFrom(id)
      .filter((road) => canTraverse(road.edge, id))
      .map((road) => road.id)
  }

  // Where you can legally arrive from
  entrances(id) {
    return this.roadsFrom(id)
      .filter((road) => canTraverse(road.edge, road.id))
      .map((road) => road.id)
  }

  #reach(start, step) {
    const seen = new Set([start])
    const queue = [start]
    while (queue.length) {
      const id = queue.shift()
      for (const next of step(id)) {
        if (!seen.has(next)) {
          seen.add(next)
          queue.push(next)
        }
      }
    }
    return seen
  }

  // Ignoring one-way rules, can every junction reach every other?
  isConnected() {
    const active = this.activeNodes()
    if (!active.length) return false
    const reached = this.#reach(active[0], (id) => this.roadsFrom(id).map((road) => road.id))
    return reached.size === active.length
  }

  // Obeying one-way rules, can you get from anywhere to anywhere? (No traps.)
  isStronglyConnected() {
    const active = this.activeNodes()
    if (!active.length) return false
    const start = active[0]
    if (this.#reach(start, (id) => this.exits(id)).size !== active.length) return false
    return this.#reach(start, (id) => this.entrances(id)).size === active.length
  }

  // Road distance (in segments, ignoring one-way rules) from one junction to all others
  distancesFrom(start) {
    const distances = new Map([[start, 0]])
    const queue = [start]
    while (queue.length) {
      const id = queue.shift()
      for (const road of this.roadsFrom(id)) {
        if (!distances.has(road.id)) {
          distances.set(road.id, distances.get(id) + 1)
          queue.push(road.id)
        }
      }
    }
    return distances
  }
}
