// Pedestrians walk the pavements, turn corners, and cross the road at zebra crossings.
// "Give pedestrians the right of way at crossings" — the original's manual.
//
// The pavement network: every road segment has a pavement strip on each side, running
// between "corner" points that sit just off each junction's corners. Where a junction
// has no road in some direction, the two corners on that side are joined by a short
// stretch of pavement, so pedestrians can walk round. Pedestrians only ever leave the
// pavement on a zebra crossing.

import { createRng, hashSeed } from '../core/rng.js'
import { DIRECTIONS } from '../city/streetGrid.js'
import { CELL, ROAD_WIDTH } from '../city/geometry.js'

export const PAVEMENT_OFFSET = ROAD_WIDTH / 2 + 3 // road centre → middle of the pavement
export const ZEBRA_HALF_WIDTH = 3 // half the crossing's width along the road
export const PEDESTRIAN_SIZE = 1.6

const ZEBRA_CHANCE = 0.3
const CROSS_CHANCE = 0.5
const CROSS_COOLDOWN = 12 // seconds before the same pedestrian will cross again
const WALK_MIN = 3
const WALK_MAX = 4.5
const GAP_DISTANCE = 32 // a moving car this close to the crossing means "wait"

const CLOTHES = ['#2a2f5a', '#6a2a2a', '#5a4a32', '#3a4a3a', '#4a4a4a', '#7a6a5a', '#262626', '#5a2a4a']
const SKIN = ['#e8c4a0', '#c68e62', '#8d5a3b', '#f0d0b0', '#b07850']
const LEGS = ['#1e1e28', '#2a2a2a', '#3a3428', '#1c2433']

const ARM_CORNERS = {
  // Which two corners of a junction sit either side of each arm
  N: [
    [-1, -1],
    [1, -1]
  ],
  S: [
    [-1, 1],
    [1, 1]
  ],
  E: [
    [1, -1],
    [1, 1]
  ],
  W: [
    [-1, -1],
    [-1, 1]
  ]
}

export class Pedestrians {
  constructor(city, count) {
    this.city = city
    this.grid = city.grid
    this.rng = createRng(hashSeed(city.seed, city.index, 0x9ed))
    this.segments = []
    this.corners = new Map() // corner key → [{ segment, end: 'a' | 'b' }]
    this.zebras = []
    this.zebrasByEdge = new Map()
    this.people = []
    this.nextId = 1
    this.killed = 0

    this.#buildNetwork()
    this.#buildZebras()
    for (let i = 0; i < count; i++) this.#spawn()
  }

  // --- the network -------------------------------------------------------

  #cornerKey(node, qx, qy) {
    return `${node}:${qx}:${qy}`
  }

  #cornerPos(node, qx, qy) {
    const { x, y } = this.grid.nodeXY(node)
    return { x: x * CELL + qx * PAVEMENT_OFFSET, y: y * CELL + qy * PAVEMENT_OFFSET }
  }

  #addSegment(nodeA, qa, nodeB, qb, extra = {}) {
    const a = this.#cornerPos(nodeA, ...qa)
    const b = this.#cornerPos(nodeB, ...qb)
    const segment = {
      id: this.segments.length,
      a,
      b,
      keyA: this.#cornerKey(nodeA, ...qa),
      keyB: this.#cornerKey(nodeB, ...qb),
      length: Math.hypot(b.x - a.x, b.y - a.y),
      zebra: null,
      ...extra
    }
    this.segments.push(segment)
    for (const [key, end] of [
      [segment.keyA, 'a'],
      [segment.keyB, 'b']
    ]) {
      if (!this.corners.has(key)) this.corners.set(key, [])
      this.corners.get(key).push({ segment, end })
    }
    return segment
  }

  #buildNetwork() {
    const { grid } = this
    this.stripsByEdge = new Map()

    // A strip each side of every road
    for (const edge of grid.edges) {
      if (!edge.present) continue
      let strips
      if (edge.axis === 'h') {
        strips = [
          this.#addSegment(edge.a, [1, -1], edge.b, [-1, -1], { edge: edge.index, side: 'N' }),
          this.#addSegment(edge.a, [1, 1], edge.b, [-1, 1], { edge: edge.index, side: 'S' })
        ]
      } else {
        strips = [
          this.#addSegment(edge.a, [-1, 1], edge.b, [-1, -1], { edge: edge.index, side: 'W' }),
          this.#addSegment(edge.a, [1, 1], edge.b, [1, -1], { edge: edge.index, side: 'E' })
        ]
      }
      this.stripsByEdge.set(edge.index, strips)
    }

    // Round the corner wherever a junction has no road on one side
    const entryArms = new Map(this.city.entries.map((entry) => [entry.node, entry.dir]))
    for (const node of grid.activeNodes()) {
      const { x, y } = grid.nodeXY(node)
      for (const dir of ['N', 'E', 'S', 'W']) {
        const hasRoad = grid.roadAt(x, y, dir) || entryArms.get(node) === dir
        if (hasRoad) continue
        const [qa, qb] = ARM_CORNERS[dir]
        this.#addSegment(node, qa, node, qb)
      }
    }
  }

  #buildZebras() {
    for (const [edgeIndex, [stripA, stripB]] of this.stripsByEdge) {
      if (!this.rng.chance(ZEBRA_CHANCE)) continue
      const edge = this.grid.edges[edgeIndex]
      const a = this.grid.nodeXY(edge.a)
      const d = edge.axis === 'h' ? DIRECTIONS.E : DIRECTIONS.S
      const zebra = {
        edge: edgeIndex,
        axis: edge.axis,
        x: a.x * CELL + d.dx * (CELL / 2),
        y: a.y * CELL + d.dy * (CELL / 2),
        stripA,
        stripB,
        busy: false
      }
      stripA.zebra = zebra
      stripB.zebra = zebra
      this.zebras.push(zebra)
      this.zebrasByEdge.set(edgeIndex, zebra)
    }
  }

  // --- people ------------------------------------------------------------

  #spawn(awayFrom = null) {
    for (let tries = 0; tries < 20; tries++) {
      const segment = this.rng.pick(this.segments)
      const t = this.rng.next() * segment.length
      const pos = pointOn(segment, t)
      if (awayFrom && Math.hypot(pos.x - awayFrom.x, pos.y - awayFrom.y) < 120) continue
      this.people.push({
        id: this.nextId++,
        segment,
        t,
        dir: this.rng.chance(0.5) ? 1 : -1,
        speed: WALK_MIN + this.rng.next() * (WALK_MAX - WALK_MIN),
        state: 'walk', // 'walk' | 'waiting' | 'crossing'
        crossing: null,
        cooldown: this.rng.next() * CROSS_COOLDOWN,
        phase: this.rng.next() * 10,
        clothes: this.rng.pick(CLOTHES),
        skin: this.rng.pick(SKIN),
        legs: this.rng.pick(LEGS)
      })
      return
    }
  }

  // Where a pedestrian is and which way they face
  pose(person) {
    if (person.state === 'crossing') {
      const { from, to, progress, length } = person.crossing
      const f = progress / length
      return {
        x: from.x + (to.x - from.x) * f,
        y: from.y + (to.y - from.y) * f,
        angle: Math.atan2(to.y - from.y, to.x - from.x)
      }
    }
    const { segment } = person
    const point = pointOn(segment, person.t)
    const angle = Math.atan2(segment.b.y - segment.a.y, segment.b.x - segment.a.x) + (person.dir < 0 ? Math.PI : 0)
    return { ...point, angle }
  }

  update(dt, traffic, lotus) {
    // A zebra is busy while anyone is on it: traffic must stop
    for (const zebra of this.zebras) zebra.busy = false
    for (const person of this.people) {
      if (person.state === 'crossing') person.crossing.zebra.busy = true
    }

    for (const person of this.people) {
      person.cooldown = Math.max(0, person.cooldown - dt)
      if (person.state === 'walk') this.#walk(person, dt)
      else if (person.state === 'waiting') this.#wait(person, traffic, lotus)
      else this.#cross(person, dt, lotus)
    }
  }

  #walk(person, dt) {
    const { segment } = person
    const before = person.t
    person.t += person.dir * person.speed * dt
    person.phase += dt * person.speed

    // Reaching the middle of a strip with a zebra: maybe cross
    const middle = segment.length / 2
    const passedMiddle = (before - middle) * (person.t - middle) <= 0
    if (segment.zebra && passedMiddle && person.cooldown === 0) {
      person.cooldown = CROSS_COOLDOWN
      if (this.rng.chance(CROSS_CHANCE)) {
        person.t = middle
        person.state = 'waiting'
        return
      }
    }

    // End of a strip: carry on round the corner
    if (person.t <= 0 || person.t >= segment.length) {
      const key = person.t <= 0 ? segment.keyA : segment.keyB
      const options = (this.corners.get(key) ?? []).filter((link) => link.segment !== segment)
      if (!options.length) {
        // Nowhere to go (a city entrance): turn back
        person.dir = -person.dir
        person.t = Math.max(0, Math.min(segment.length, person.t))
        return
      }
      const next = this.rng.pick(options)
      person.segment = next.segment
      person.dir = next.end === 'a' ? 1 : -1
      person.t = next.end === 'a' ? 0 : next.segment.length
    }
  }

  // Wait at the kerb for a gap in the traffic
  #wait(person, traffic, lotus) {
    const zebra = person.segment.zebra
    const approaching = (x, y, speed) =>
      Math.abs(speed) > 2 && Math.hypot(x - zebra.x, y - zebra.y) < GAP_DISTANCE

    // Something sitting on the crossing itself (a queue, or the Lotus) also means wait
    const along = (x, y) => (zebra.axis === 'h' ? Math.abs(x - zebra.x) : Math.abs(y - zebra.y))
    const across = (x, y) => (zebra.axis === 'h' ? Math.abs(y - zebra.y) : Math.abs(x - zebra.x))
    const onCrossing = (x, y) => along(x, y) < ZEBRA_HALF_WIDTH + 7 && across(x, y) < ROAD_WIDTH / 2

    if (approaching(lotus.x, lotus.y, lotus.speed) || onCrossing(lotus.x, lotus.y)) return
    for (const car of traffic.cars) {
      const pose = traffic.pose(car)
      if (approaching(pose.x, pose.y, car.speed) || onCrossing(pose.x, pose.y)) return
    }

    const from = pointOn(person.segment, person.t)
    const other = person.segment === zebra.stripA ? zebra.stripB : zebra.stripA
    const to = pointOn(other, other.length / 2)
    person.state = 'crossing'
    person.crossing = { zebra, from, to, other, progress: 0, length: Math.hypot(to.x - from.x, to.y - from.y) }
    zebra.busy = true
  }

  #cross(person, dt, lotus) {
    const c = person.crossing
    // Don't walk into the Lotus if it's sitting on the crossing
    const pose = this.pose(person)
    const ahead = { x: pose.x + Math.cos(pose.angle) * 2.5, y: pose.y + Math.sin(pose.angle) * 2.5 }
    if (Math.hypot(ahead.x - lotus.x, ahead.y - lotus.y) < 5.5) return

    c.progress += person.speed * dt
    person.phase += dt * person.speed
    if (c.progress >= c.length) {
      person.segment = c.other
      person.t = c.other.length / 2
      person.dir = this.rng.chance(0.5) ? 1 : -1
      person.state = 'walk'
      person.crossing = null
    }
  }

  knockDown(person, lotus) {
    this.people = this.people.filter((p) => p !== person)
    this.killed++
    // Someone new appears elsewhere in the city, out of sight
    this.#spawn(lotus)
  }
}

function pointOn(segment, t) {
  const f = segment.length ? Math.max(0, Math.min(1, t / segment.length)) : 0
  return { x: segment.a.x + (segment.b.x - segment.a.x) * f, y: segment.a.y + (segment.b.y - segment.a.y) * f }
}
