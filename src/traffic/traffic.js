// Civilian traffic. In the original every innocent car is black; only the
// smugglers are coloured. Cars keep to their lane, obey lights, give way at
// junctions, queue, and turn round at dead ends.

import { createRng, hashSeed } from '../core/rng.js'
import { DIRECTIONS, canTraverse } from '../city/streetGrid.js'
import { lightState } from '../city/trafficLights.js'
import {
  CELL,
  CLEARANCE,
  laneOffset,
  leftOf,
  nodePosition,
  directionBetween,
  axisOf
} from '../city/geometry.js'
import { ZEBRA_HALF_WIDTH } from '../pedestrians/pedestrians.js'

export const CAR_LENGTH = 11
export const CAR_WIDTH = 6

const GAP = 3 // bumper-to-bumper space kept in queues
const ACCEL = 35
const BRAKE = 70 // comfortable braking, used to plan stops
const MAX_BRAKE = 200 // hard limit, so a car can always honour its plan
const CRUISE_MIN = 40
const CRUISE_MAX = 58
const TURN_SPEED = 22
const UTURN_SPEED = 10
const LOOK_AHEAD = 70
const STUCK_LIMIT = 30 // seconds; a civilian stuck this long is quietly replaced (gridlock breaker)
const PARKED_OFFSET = 13 // parked cars pull right in to the kerb, clear of the lane

const LEFT_TURN = { N: 'W', W: 'S', S: 'E', E: 'N' }
const RIGHT_TURN = { N: 'E', E: 'S', S: 'W', W: 'N' }

const laneKey = (edgeIndex, to, lane) => `${edgeIndex}>${to}:${lane}`

function turnKind(inDir, outDir) {
  if (inDir === outDir) return 'straight'
  if (LEFT_TURN[inDir] === outDir) return 'left'
  if (RIGHT_TURN[inDir] === outDir) return 'right'
  return 'uturn'
}

const turnSpeed = (kind, cruise) =>
  kind === 'straight' ? cruise : kind === 'uturn' ? UTURN_SPEED : TURN_SPEED

const brakingDistance = (speed) => (speed * speed) / (2 * BRAKE)

const TURN_RANK = { left: 0, straight: 1, right: 2, uturn: 3 }

// Would two movements through the same junction collide?
function movementsConflict(a, b) {
  if (axisOf(a.inDir) !== axisOf(b.inDir)) return true // crossing traffic
  if (a.exitKey === b.exitKey) return true // both heading for the same lane

  if (a.inDir === b.inDir) {
    if (a.inLane === b.inLane) return false // one behind the other: spacing is handled separately
    // Side by side on a one-way street: fine only if their paths don't cross.
    // The near-side car must be turning "more to the left" than the offside one.
    const [near, off] = a.inLane === 0 ? [a, b] : [b, a]
    if (near.kind === 'straight' && off.kind === 'straight') return false
    return TURN_RANK[near.kind] >= TURN_RANK[off.kind]
  }

  // Opposite directions: fine unless someone cuts across (right turn or U-turn)
  return a.kind === 'right' || b.kind === 'right' || a.kind === 'uturn' || b.kind === 'uturn'
}

function bezierPoint(p0, p1, p2, t) {
  const u = 1 - t
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
  }
}

function bezierTangent(p0, p1, p2, t) {
  return {
    x: 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
  }
}

function bezierLength(p0, p1, p2) {
  let length = 0
  let previous = p0
  for (let i = 1; i <= 16; i++) {
    const point = bezierPoint(p0, p1, p2, i / 16)
    length += Math.hypot(point.x - previous.x, point.y - previous.y)
    previous = point
  }
  return length
}

export class Traffic {
  constructor(city, count) {
    this.city = city
    this.grid = city.grid
    this.rng = createRng(hashSeed(city.seed, city.index, 0x7a4f))
    this.roads = this.grid.edges.filter((edge) => edge.present)
    this.lightsByNode = new Map(city.lights.map((light) => [light.node, light]))
    this.cars = []
    this.nextId = 1
    this.time = 0
    this.unjams = 0
    this.player = null // the Lotus's position, so traffic can stop for it
    this.zebrasByEdge = new Map() // set by the game: edge index → zebra crossing
    this.events = [] // { type: 'arrived' | 'parked', car } for the mission to act on
    this.distanceTables = new Map()
    this.#index()
    this.setCount(count)
  }

  get count() {
    return this.cars.length
  }

  get civilianCount() {
    return this.cars.filter((car) => car.role === 'civilian').length
  }

  // Civilian traffic only: smugglers come and go with the mission
  setCount(count) {
    const target = Math.max(0, count)
    while (this.civilianCount > target) {
      const index = this.cars.findLastIndex((car) => car.role === 'civilian')
      this.cars.splice(index, 1)
    }
    let tries = 0
    while (this.civilianCount < target && tries++ < target * 30) this.#spawn()
    this.#index()
  }

  // Bring a special car into the city at an entrance. Returns the car, or null if the
  // entrance road is busy right now (try again next frame).
  addAtEntrance(entry, spec) {
    const node = entry.node
    const exits = this.grid.exits(node)
    if (!exits.length) return null
    const to = this.rng.pick(exits)
    const dir = directionBetween(this.grid, node, to)
    const { x, y } = this.grid.nodeXY(node)
    const edge = this.grid.roadAt(x, y, dir)
    const s = CLEARANCE + CAR_LENGTH / 2 + 1
    const lane = 0

    this.#index()
    const queue = this.lanes.get(laneKey(edge.index, to, lane)) ?? []
    if (queue.some((other) => Math.abs(other.s - s) < CAR_LENGTH + GAP * 2)) return null
    if ((this.inJunction.get(node) ?? []).length) return null

    const car = this.#makeCar({ edge, from: node, to, lane, s, ...spec })
    this.cars.push(car)
    this.#index()
    return car
  }

  #makeCar({ edge, from, to, lane, s, role = 'civilian', cruise, ...extra }) {
    const car = {
      id: this.nextId++,
      role,
      edge,
      from,
      to,
      dir: directionBetween(this.grid, from, to),
      lane,
      s,
      speed: 0,
      cruise: cruise ?? CRUISE_MIN + this.rng.next() * (CRUISE_MAX - CRUISE_MIN),
      state: 'road',
      turn: null,
      plan: null,
      committed: false,
      waiting: 0,
      stuckFor: 0,
      goal: null, // node to drive to
      goalEdge: null, // or a parking place: { from, to, s }
      ignoreLights: false,
      panic: false, // fleeing: random turns instead of the best route
      ...extra
    }
    car.plan = this.#planNext(car)
    return car
  }

  // Send a car somewhere: a node, or a parking place on a road
  setGoal(car, { node = null, park = null } = {}) {
    car.goal = node
    car.goalEdge = park
    // Re-plan the next junction now (unless it's already committed to it)
    if (car.state === 'road' && !car.committed) car.plan = this.#planNext(car)
  }

  // Pull in to the kerb and stop, out of the traffic lane
  park(car) {
    const pose = this.pose(car)
    const left = car.state === 'road' ? leftOf(car.dir) : { x: -Math.sin(pose.angle), y: Math.cos(pose.angle) }
    const shift = car.state === 'road' ? PARKED_OFFSET - laneOffset(car.lane) : 0
    car.parkedAt = { edge: car.edge, from: car.from, to: car.to, dir: car.dir, s: car.s }
    car.parkedPose = { x: pose.x + left.x * shift, y: pose.y + left.y * shift, angle: pose.angle }
    if (car.state === 'junction') {
      // Stopped mid-junction (a surrender): stay exactly where it is
      car.parkedAt = null
      car.parkedPose = pose
    }
    car.state = 'parked'
    car.speed = 0
    car.committed = false
    car.turn = null
  }

  // Pull out from the kerb back into the lane. False if the lane isn't clear yet.
  unpark(car) {
    const at = car.parkedAt
    if (!at) return false
    this.#index()
    const queue = this.lanes.get(laneKey(at.edge.index, at.to, 0)) ?? []
    if (queue.some((other) => Math.abs(other.s - at.s) < CAR_LENGTH + GAP * 2)) return false
    Object.assign(car, { edge: at.edge, from: at.from, to: at.to, dir: at.dir, s: at.s, lane: 0 })
    car.state = 'road'
    car.parkedPose = null
    car.plan = this.#planNext(car)
    this.#index()
    return true
  }

  remove(car) {
    this.cars = this.cars.filter((other) => other !== car)
    this.#index()
  }

  update(dt) {
    this.time += dt
    this.#index()

    for (const car of this.cars) {
      if (car.state === 'road') this.#updateOnRoad(car, dt)
      else if (car.state === 'junction') this.#updateInJunction(car, dt)
    }

    // Gridlock breaker: very rare, but a civilian that hasn't moved for ages is replaced
    const stuck = this.cars.filter((car) => car.role === 'civilian' && car.stuckFor > STUCK_LIMIT)
    if (stuck.length) {
      this.cars = this.cars.filter((car) => !stuck.includes(car))
      this.#index()
      stuck.forEach(() => this.#spawn())
      this.unjams += stuck.length
    }
  }

  // Where a car is and which way it's pointing, in world units
  pose(car) {
    if (car.state === 'parked') return car.parkedPose
    if (car.state === 'junction') {
      const { p0, p1, p2, length, t } = car.turn
      const u = Math.min(1, t / length)
      const point = bezierPoint(p0, p1, p2, u)
      const tangent = bezierTangent(p0, p1, p2, u)
      return { x: point.x, y: point.y, angle: Math.atan2(tangent.y, tangent.x) }
    }
    const start = nodePosition(this.grid, car.from)
    const d = DIRECTIONS[car.dir]
    const left = leftOf(car.dir)
    const offset = laneOffset(car.lane)
    return {
      x: start.x + d.dx * car.s + left.x * offset,
      y: start.y + d.dy * car.s + left.y * offset,
      angle: Math.atan2(d.dy, d.dx)
    }
  }

  // --- bookkeeping -------------------------------------------------------

  #index() {
    this.lanes = new Map() // laneKey → cars on that lane, sorted by distance travelled
    this.inJunction = new Map() // node → cars currently crossing it
    this.committed = new Map() // node → cars past the point of no return, about to enter

    for (const car of this.cars) {
      if (car.state === 'road') {
        pushTo(this.lanes, this.#laneKeyOf(car), car)
        if (car.committed) pushTo(this.committed, car.to, car)
      } else if (car.state === 'junction') {
        pushTo(this.inJunction, car.turn.node, car)
      }
    }
    for (const queue of this.lanes.values()) queue.sort((a, b) => a.s - b.s)
  }

  #laneKeyOf(car) {
    return laneKey(car.edge.index, car.to, car.lane)
  }

  #movementOf(car) {
    return { inDir: car.dir, inLane: car.lane, kind: car.plan.kind, exitKey: this.#exitKeyOf(car.plan) }
  }

  #exitKeyOf(plan) {
    return laneKey(plan.edge.index, plan.to, plan.lane)
  }

  #spawn() {
    const edge = this.rng.pick(this.roads)
    const ends = [
      [edge.a, edge.b],
      [edge.b, edge.a]
    ].filter(([from]) => canTraverse(edge, from))
    const [from, to] = this.rng.pick(ends)
    const lane = edge.oneWay ? this.rng.int(0, 1) : 0
    const s = CLEARANCE + CAR_LENGTH + this.rng.next() * (CELL - 2 * CLEARANCE - 2 * CAR_LENGTH)

    const queue = this.lanes.get(laneKey(edge.index, to, lane)) ?? []
    if (queue.some((other) => Math.abs(other.s - s) < CAR_LENGTH + GAP * 2)) return false
    {
      const start = nodePosition(this.grid, from)
      const d = DIRECTIONS[directionBetween(this.grid, from, to)]
      if (this.#nearPlayer(start.x + d.dx * s, start.y + d.dy * s)) return false
    }

    const car = this.#makeCar({ edge, from, to, lane, s })
    this.cars.push(car)
    pushTo(this.lanes, this.#laneKeyOf(car), car)
    this.lanes.get(this.#laneKeyOf(car)).sort((a, b) => a.s - b.s)
    return true
  }

  // Road distance (in segments, obeying one-way streets) from every junction to a target
  #distancesTo(target) {
    let table = this.distanceTables.get(target)
    if (table) return table
    table = new Map([[target, 0]])
    const queue = [target]
    while (queue.length) {
      const id = queue.shift()
      for (const previous of this.grid.entrances(id)) {
        if (!table.has(previous)) {
          table.set(previous, table.get(id) + 1)
          queue.push(previous)
        }
      }
    }
    this.distanceTables.set(target, table)
    return table
  }

  // Decide what to do at the junction ahead. Civilians wander (mostly straight on);
  // a car with somewhere to be takes the shortest legal route, unless it's panicking.
  #planNext(car) {
    const node = car.to
    let options = this.grid.exits(node).filter((id) => id !== car.from)
    if (!options.length) options = [car.from] // dead end: turn round

    const choices = options.map((id) => {
      const dir = directionBetween(this.grid, node, id)
      const kind = turnKind(car.dir, dir)
      return { id, dir, kind, weight: kind === 'straight' ? 2 : 1 }
    })

    let choice = null
    const target = car.goalEdge ? car.goalEdge.from : car.goal
    if (target !== null && target !== undefined && !car.panic) {
      if (car.goalEdge && node === car.goalEdge.from) {
        choice = choices.find((c) => c.id === car.goalEdge.to) ?? null
        // Arrived from the far end of the very road we want: a smuggler will U-turn for it
        if (!choice && car.goalEdge.to === car.from && this.grid.exits(node).includes(car.from)) {
          choice = { id: car.from, dir: directionBetween(this.grid, node, car.from), kind: 'uturn' }
        }
      }
      if (!choice && node !== target) {
        const distances = this.#distancesTo(target)
        let best = Infinity
        for (const option of this.rng.shuffle(choices)) {
          const distance = distances.get(option.id) ?? Infinity
          if (distance < best) {
            best = distance
            choice = option
          }
        }
      }
    }

    if (!choice) {
      let roll = this.rng.next() * choices.reduce((sum, option) => sum + option.weight, 0)
      choice = choices[0]
      for (const option of choices) {
        roll -= option.weight
        if (roll <= 0) {
          choice = option
          break
        }
      }
    }

    const { x, y } = this.grid.nodeXY(node)
    const edge = this.grid.roadAt(x, y, choice.dir)
    let lane = 0
    if (edge.oneWay) {
      // Left turns into the near-side lane, right turns into the offside lane
      if (choice.kind === 'left') lane = 0
      else if (choice.kind === 'right') lane = 1
      else lane = car.edge.oneWay ? car.lane : this.rng.int(0, 1)
    }

    return { to: choice.id, edge, dir: choice.dir, kind: choice.kind, lane }
  }

  // The curve a car follows through a junction, from its stop line to the next road
  #makeTurn(car) {
    const { plan } = car
    const centre = nodePosition(this.grid, car.to)
    const din = DIRECTIONS[car.dir]
    const dout = DIRECTIONS[plan.dir]
    const leftIn = leftOf(car.dir)
    const leftOut = leftOf(plan.dir)
    const offIn = laneOffset(car.lane)
    const offOut = laneOffset(plan.lane)

    const p0 = {
      x: centre.x - din.dx * CLEARANCE + leftIn.x * offIn,
      y: centre.y - din.dy * CLEARANCE + leftIn.y * offIn
    }
    const p2 = {
      x: centre.x + dout.dx * CLEARANCE + leftOut.x * offOut,
      y: centre.y + dout.dy * CLEARANCE + leftOut.y * offOut
    }

    let p1
    if (plan.kind === 'straight') p1 = { x: (p0.x + p2.x) / 2, y: (p0.y + p2.y) / 2 }
    else if (plan.kind === 'uturn') p1 = { x: centre.x + din.dx * CLEARANCE, y: centre.y + din.dy * CLEARANCE }
    else if (din.dx !== 0) p1 = { x: p2.x, y: p0.y }
    else p1 = { x: p0.x, y: p2.y }

    return {
      node: car.to,
      p0,
      p1,
      p2,
      length: bezierLength(p0, p1, p2),
      t: 0,
      inDir: car.dir,
      inLane: car.lane,
      kind: plan.kind,
      exitKey: this.#exitKeyOf(plan)
    }
  }

  // --- the player ---------------------------------------------------------

  // Distance to the Lotus if it's in this car's path ahead, else Infinity
  #playerAhead(car) {
    if (!this.player) return Infinity
    const pose = this.pose(car)
    const dx = this.player.x - pose.x
    const dy = this.player.y - pose.y
    const cos = Math.cos(pose.angle)
    const sin = Math.sin(pose.angle)
    const ahead = dx * cos + dy * sin
    const across = -dx * sin + dy * cos
    if (ahead <= 0 || ahead > LOOK_AHEAD || Math.abs(across) > CAR_WIDTH + 2) return Infinity
    return ahead - CAR_LENGTH - GAP
  }

  // How far this car can go before the edge of a busy zebra crossing (Infinity if none)
  #zebraGap(car) {
    const zebra = this.zebrasByEdge.get(car.edge.index)
    if (!zebra || !zebra.busy) return Infinity
    const front = car.s + CAR_LENGTH / 2
    const crossingStart = CELL / 2 - ZEBRA_HALF_WIDTH - 1
    if (front > crossingStart + 1.5) return Infinity // already on it: carry on over
    return crossingStart - front
  }

  #playerInJunction(node) {
    if (!this.player) return false
    const centre = nodePosition(this.grid, node)
    const reach = CLEARANCE + CAR_LENGTH / 2
    return Math.abs(this.player.x - centre.x) < reach && Math.abs(this.player.y - centre.y) < reach
  }

  // Spawning: don't drop a car on top of the player
  #nearPlayer(x, y) {
    return this.player && Math.hypot(this.player.x - x, this.player.y - y) < CAR_LENGTH * 3
  }

  // --- rules of the road -------------------------------------------------

  #mayEnter(car, distanceToLine) {
    const node = car.to
    const light = this.lightsByNode.get(node)

    if (light && !car.ignoreLights) {
      const state = lightState(light, this.time)
      const signal = axisOf(car.dir) === 'ns' ? state.ns : state.ew
      if (signal === 'red') return false
      // On amber: stop if you comfortably can, otherwise carry on through
      if (signal === 'amber' && distanceToLine > brakingDistance(car.speed) + 1) return false
    }

    // Give way to the Lotus if it's sitting in (or swinging through) the junction
    if (this.#playerInJunction(node)) return false

    const mine = this.#movementOf(car)

    for (const other of this.inJunction.get(node) ?? []) {
      const theirs = other.turn
      if (movementsConflict(mine, theirs)) return false
      // Same approach: let the car in front get clear first
      if (theirs.inDir === car.dir && theirs.t < CAR_LENGTH + GAP * 2) return false
    }

    for (const other of this.committed.get(node) ?? []) {
      // A committed car in our own lane is simply ahead of us in the queue
      if (other === car || (other.dir === car.dir && other.lane === car.lane)) continue
      if (movementsConflict(mine, this.#movementOf(other))) return false
    }

    // Don't block the junction: only go if there's room on the far side
    const exitQueue = this.lanes.get(mine.exitKey) ?? []
    if (exitQueue.some((other) => other.s < CLEARANCE + CAR_LENGTH + GAP)) return false

    return true
  }

  #updateOnRoad(car, dt) {
    const lineS = CELL - CLEARANCE
    const distanceToLine = lineS - car.s
    const queue = this.lanes.get(this.#laneKeyOf(car)) ?? []
    const leader = queue[queue.indexOf(car) + 1]

    let obstacle = Infinity
    if (leader) obstacle = leader.s - car.s - CAR_LENGTH - GAP
    else {
      // No one ahead on this road, but the car in front may have only just entered the junction
      for (const other of this.inJunction.get(car.to) ?? []) {
        if (other.turn.inDir !== car.dir || other.turn.inLane !== car.lane) continue
        obstacle = Math.min(obstacle, distanceToLine + other.turn.t - CAR_LENGTH - GAP)
      }
    }

    const playerGap = this.#playerAhead(car)
    obstacle = Math.min(obstacle, playerGap)

    // Stop for anyone on a zebra crossing (unless we're already on it)
    const zebraGap = this.#zebraGap(car)
    obstacle = Math.min(obstacle, zebraGap)

    // Brake gently to a stop at a parking place
    const parkingSpot = car.goalEdge
    if (parkingSpot && car.edge.index === parkingSpot.edge && car.to === parkingSpot.to) {
      obstacle = Math.min(obstacle, parkingSpot.s - car.s + 0.6)
    }

    let allowed = car.committed
    if (!car.committed && distanceToLine < LOOK_AHEAD) {
      allowed = this.#mayEnter(car, distanceToLine)
      if (!allowed) obstacle = Math.min(obstacle, distanceToLine - 0.5)
      else if (distanceToLine <= brakingDistance(car.speed) + 2) {
        car.committed = true
        pushTo(this.committed, car.to, car)
      }
    }

    let target = car.cruise
    if (obstacle < Infinity) target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, obstacle)))
    if (distanceToLine < LOOK_AHEAD) {
      const cornerSpeed = turnSpeed(car.plan.kind, car.cruise)
      target = Math.min(target, Math.sqrt(cornerSpeed * cornerSpeed + 2 * BRAKE * Math.max(0, distanceToLine)))
    }

    this.#accelerate(car, target, dt)
    const startS = car.s
    car.s += car.speed * dt

    if (zebraGap < Infinity) car.s = Math.min(car.s, startS + Math.max(0, zebraGap))

    // Never drive into the Lotus, even if it cuts in sharply
    if (playerGap < Infinity) {
      car.s = Math.min(car.s, startS + Math.max(0, playerGap))
      if (playerGap <= 0) car.speed = 0
    }

    // Never run into the car in front or through a stop line we weren't allowed past
    if (leader) car.s = Math.min(car.s, leader.s - CAR_LENGTH - 0.5)
    if (!allowed) car.s = Math.min(car.s, lineS - 0.5)

    // Reached a parking place: pull in
    const park = car.goalEdge
    if (park && car.edge.index === park.edge && car.to === park.to && car.s >= park.s) {
      this.park(car)
      car.goalEdge = null
      this.events.push({ type: 'parked', car })
      return
    }

    if (car.s >= lineS) {
      const overflow = car.s - lineS
      car.turn = this.#makeTurn(car)
      car.turn.t = overflow
      car.state = 'junction'
      car.committed = false
      removeFrom(this.lanes.get(this.#laneKeyOf(car)), car)
      removeFrom(this.committed.get(car.to), car)
      pushTo(this.inJunction, car.to, car)
      if (car.goal === car.to) this.events.push({ type: 'arrived', car, node: car.to })
    }
  }

  #updateInJunction(car, dt) {
    const { turn } = car
    let obstacle = Infinity

    // The queue on the road we're turning into
    const exitQueue = this.lanes.get(turn.exitKey) ?? []
    const exitLeader = exitQueue.reduce((best, other) => (!best || other.s < best.s ? other : best), null)
    if (exitLeader) obstacle = turn.length - turn.t + (exitLeader.s - CLEARANCE) - CAR_LENGTH - GAP

    // A car ahead of us on the same path through the junction
    for (const other of this.inJunction.get(turn.node) ?? []) {
      if (other === car || other.turn.exitKey !== turn.exitKey || other.turn.inDir !== turn.inDir) continue
      if (other.turn.t > turn.t) obstacle = Math.min(obstacle, other.turn.t - turn.t - CAR_LENGTH - GAP)
    }

    const playerGap = this.#playerAhead(car)
    obstacle = Math.min(obstacle, playerGap)

    let target = turnSpeed(turn.kind, car.cruise)
    if (obstacle < Infinity) target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, obstacle)))
    this.#accelerate(car, target, dt)
    if (playerGap <= 0) car.speed = 0
    turn.t += car.speed * dt

    if (turn.t >= turn.length) {
      const overflow = turn.t - turn.length
      const { plan } = car
      removeFrom(this.inJunction.get(turn.node), car)

      car.from = turn.node
      car.to = plan.to
      car.edge = plan.edge
      car.dir = plan.dir
      car.lane = plan.lane
      car.s = CLEARANCE + overflow
      car.state = 'road'
      car.turn = null
      car.plan = this.#planNext(car)

      const key = this.#laneKeyOf(car)
      pushTo(this.lanes, key, car)
      this.lanes.get(key).sort((a, b) => a.s - b.s)
    }
  }

  #accelerate(car, target, dt) {
    if (target > car.speed) car.speed = Math.min(target, car.speed + ACCEL * dt)
    else car.speed = Math.max(target, car.speed - MAX_BRAKE * dt)

    if (car.speed < 0.5) car.stuckFor += dt
    else car.stuckFor = 0
  }
}

function pushTo(map, key, value) {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function removeFrom(list, value) {
  if (!list) return
  const index = list.indexOf(value)
  if (index !== -1) list.splice(index, 1)
}
