// The player's Lotus, driven exactly as in the original:
//   Q / A      accelerate / brake. Holding A at a standstill engages reverse.
//   O / P      change lane, but only while moving.
//   Space+O/P  swing round 90 degrees, to take a corner or as part of a three-point turn.
//              The swing only progresses while the car is moving.

import { DIRECTIONS } from '../city/streetGrid.js'
import { CELL, LANE_OFFSET, leftOf } from '../city/geometry.js'
import { CAR_LENGTH, CAR_WIDTH } from '../traffic/traffic.js'

export const LOTUS_LENGTH = CAR_LENGTH
export const LOTUS_WIDTH = CAR_WIDTH

const MAX_SPEED = 200 // world units per second (about 150 mph on the dial)
const MAX_REVERSE = 28
const ACCEL = 30
const BRAKE = 110
const REVERSE_ACCEL = 25
const DRAG = 12 // engine braking when you lift off
const REVERSE_DELAY = 0.3 // seconds held at a standstill before reverse engages
// A swing turns the car a fixed amount per distance travelled, so it only turns while
// moving and always draws the same tight arc at low speed (three-point turns work).
// Swing too fast and the arc widens sharply: brake for corners or meet the kerb.
const SWING_DISTANCE = 11 // units travelled during a full 90-degree swing at safe speed
const SAFE_SWING_SPEED = 70 // about 52 mph
const HIT_DEBOUNCE = 0.4 // seconds clear of an obstacle before another hit counts
const LANE_CHANGE_SPEED = 32 // sideways units per second at full effect

export const MPH_PER_UNIT = 0.75

const LEFT_TURN = { N: 'W', W: 'S', S: 'E', E: 'N' }
const RIGHT_TURN = { N: 'E', E: 'S', S: 'W', W: 'N' }

const angleOf = (dir) => Math.atan2(DIRECTIONS[dir].dy, DIRECTIONS[dir].dx)

export class Lotus {
  constructor(city) {
    this.city = city
    this.reset()
  }

  // As in the original, start near the centre: on a road two junctions out, facing inwards
  reset() {
    const start = this.#startingPlace()
    const left = leftOf(start.heading)

    this.heading = start.heading
    this.angle = angleOf(start.heading)
    this.laneSide = 1 // +1 near side (left), -1 offside (right)
    this.x = start.x + left.x * LANE_OFFSET
    this.y = start.y + left.y * LANE_OFFSET
    this.speed = 0
    this.standstillHeld = 0
    this.swing = null
    this.touching = null // what we're currently pressed against: 'kerb' | 'car' | null
    this.clearFor = HIT_DEBOUNCE
    this.disabledFor = 0 // "Lotus incapacitated": no control while this counts down

    // The car's condition (managed by the game, see game.js)
    this.fuel = 1 // 0 = E, 1 = F
    this.temperature = 0.3 // 0 = C, 1 = H
    this.engine = 'ok' // 'ok' | 'fault' | 'seized'
    this.power = 1 // engine power; misfiring cuts it
    this.dead = false // crashed, seized or out of fuel: waiting to be replaced
  }

  // Can the engine drive the wheels right now?
  get running() {
    return !this.dead && this.fuel > 0 && this.engine !== 'seized'
  }

  #startingPlace() {
    const { grid, centre } = this.city
    const distances = grid.distancesFrom(centre)
    for (const [node, distance] of distances) {
      if (distance !== 2) continue
      for (const road of grid.roadsFrom(node)) {
        if (distances.get(road.id) !== 1 || !grid.exits(node).includes(road.id)) continue
        const a = grid.nodeXY(node)
        const d = DIRECTIONS[road.dir]
        return { x: a.x * CELL + d.dx * CELL * 0.3, y: a.y * CELL + d.dy * CELL * 0.3, heading: road.dir }
      }
    }
    // Fallback: just inside an entrance
    const entry = this.city.entries[0]
    const { x, y } = grid.nodeXY(entry.node)
    const out = DIRECTIONS[entry.dir]
    return { x: x * CELL + out.dx * CELL * 0.5, y: y * CELL + out.dy * CELL * 0.5, heading: out.opposite }
  }

  // Shot by a hit car: the car swerves towards one side and you lose control for a moment
  incapacitate(seconds, side) {
    this.disabledFor = seconds
    this.laneSide = side * 1.9 // beyond the lane: straight for the kerb unless it wears off in time
  }

  get mph() {
    return Math.round(Math.abs(this.speed) * MPH_PER_UNIT)
  }

  // Steering-wheel position from -1 (full left) to 1 (full right)
  get steer() {
    if (this.swing) {
      const direction = this.swing.turnsLeft ? -1 : 1
      return direction * Math.sin(Math.PI * Math.min(1, this.swing.progress * 1.15))
    }
    return (this.laneSteer ?? 0) * 0.35
  }

  get reversing() {
    return this.speed < 0
  }

  get rect() {
    return { x: this.x, y: this.y, angle: this.angle, length: LOTUS_LENGTH, width: LOTUS_WIDTH }
  }

  // Returns any new bump this step: { kind: 'kerb' | 'car', car? } or null.
  // `blocked(rect)` is supplied by the game and says what (if anything) a pose would hit.
  update(dt, input, blocked) {
    const neutral = { accelerate: false, brake: false, swingLeft: false, swingRight: false, laneLeft: false, laneRight: false }
    if (this.dead) input = neutral
    else if (!this.running) input = { ...input, accelerate: false }
    if (this.disabledFor > 0) {
      this.disabledFor -= dt
      input = { accelerate: false, brake: false, swingLeft: false, swingRight: false, laneLeft: false, laneRight: false }
      if (this.disabledFor <= 0) this.laneSide = this.laneSide > 0 ? 1 : -1
    }
    this.#updateSpeed(dt, input)

    if (!this.swing) {
      if (input.swingLeft) this.#startSwing(LEFT_TURN[this.heading])
      else if (input.swingRight) this.#startSwing(RIGHT_TURN[this.heading])
      else if (Math.abs(this.speed) > 1) {
        if (input.laneLeft) this.laneSide = 1
        if (input.laneRight) this.laneSide = -1
      }
    } else if ((input.swingLeft && this.swing.turnsLeft === false) || (input.swingRight && this.swing.turnsLeft)) {
      // Swinging the other way mid-swing turns you back to where you started
      this.#reverseSwing()
    }

    let next = this.swing ? this.#swingStep(dt) : this.#driveStep(dt)
    let hit = blocked({ ...next, length: LOTUS_LENGTH, width: LOTUS_WIDTH })

    // A swing that's blocked can still move straight along the car's current angle,
    // so you can always creep forwards or back out of a tight spot and carry on turning
    if (hit && this.swing && Math.abs(this.speed) > 0.5) {
      const straight = {
        x: this.x + Math.cos(this.angle) * this.speed * dt,
        y: this.y + Math.sin(this.angle) * this.speed * dt,
        angle: this.angle
      }
      if (!blocked({ ...straight, length: LOTUS_LENGTH, width: LOTUS_WIDTH })) {
        next = straight
        hit = null
      }
    }

    if (hit) {
      // Stop dead against whatever we hit; stay where we were.
      // Grinding against the same thing only counts once.
      this.speed = 0
      const isNew = this.touching !== hit.kind || this.clearFor >= HIT_DEBOUNCE
      this.touching = hit.kind
      this.clearFor = 0
      return isNew ? hit : null
    }

    this.clearFor += dt
    if (this.clearFor >= HIT_DEBOUNCE) this.touching = null
    this.x = next.x
    this.y = next.y
    this.angle = next.angle
    if (this.swing && next.swingProgress !== undefined) {
      this.swing.progress = next.swingProgress
      if (this.swing.progress >= 1) this.#finishSwing()
    }
    return null
  }

  #updateSpeed(dt, input) {
    if (input.accelerate) {
      this.standstillHeld = 0
      // Accelerating while reversing brakes first
      this.speed =
        this.speed < 0 ? Math.min(0, this.speed + BRAKE * dt) : Math.min(MAX_SPEED, this.speed + ACCEL * this.power * dt)
    } else if (input.brake) {
      if (this.speed > 0) {
        this.speed = Math.max(0, this.speed - BRAKE * dt)
        this.standstillHeld = 0
      } else if (this.speed === 0 && this.standstillHeld < REVERSE_DELAY) {
        this.standstillHeld += dt
      } else if (this.running) {
        this.speed = Math.max(-MAX_REVERSE, this.speed - REVERSE_ACCEL * this.power * dt)
      }
    } else {
      this.standstillHeld = 0
      if (this.speed > 0) this.speed = Math.max(0, this.speed - DRAG * dt)
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + DRAG * 2 * dt)
    }
  }

  #startSwing(newHeading) {
    const from = angleOf(this.heading)
    const turnsLeft = LEFT_TURN[this.heading] === newHeading
    const tooFast = Math.max(1, Math.abs(this.speed) / SAFE_SWING_SPEED)
    this.swing = {
      from,
      to: from + (turnsLeft ? -Math.PI / 2 : Math.PI / 2),
      oldHeading: this.heading,
      newHeading,
      turnsLeft,
      progress: 0,
      distance: SWING_DISTANCE * tooFast * tooFast
    }
  }

  // Undo a swing part-way: rotate back towards the original heading from where we are now
  #reverseSwing() {
    const { swing } = this
    swing.from = this.angle
    swing.to = angleOf(swing.oldHeading)
    // Keep the angles on the same side of ±180 so the turn goes the short way
    while (swing.to - swing.from > Math.PI) swing.to -= Math.PI * 2
    while (swing.from - swing.to > Math.PI) swing.to += Math.PI * 2
    swing.distance = Math.max(1, swing.distance * swing.progress)
    swing.progress = 0
    ;[swing.oldHeading, swing.newHeading] = [swing.newHeading, swing.oldHeading]
    swing.turnsLeft = !swing.turnsLeft
  }

  #finishSwing() {
    this.heading = this.swing.newHeading
    this.angle = angleOf(this.heading)
    this.swing = null

    // Settle into whichever lane of the new road we're nearest
    const left = leftOf(this.heading)
    const centre = this.#roadCentre()
    const offset = (this.x - centre.x) * left.x + (this.y - centre.y) * left.y
    this.laneSide = offset >= 0 ? 1 : -1
  }

  // While swinging, the car travels along its current (rotating) direction
  #swingStep(dt) {
    const travelled = Math.abs(this.speed) * dt
    const progress = Math.min(1, this.swing.progress + travelled / this.swing.distance)
    const angle = this.swing.from + (this.swing.to - this.swing.from) * progress
    return {
      x: this.x + Math.cos(angle) * this.speed * dt,
      y: this.y + Math.sin(angle) * this.speed * dt,
      angle,
      swingProgress: progress
    }
  }

  // Normal driving: straight along the heading, drifting sideways towards the chosen lane
  #driveStep(dt) {
    const d = DIRECTIONS[this.heading]
    const left = leftOf(this.heading)
    const centre = this.#roadCentre()
    const offset = (this.x - centre.x) * left.x + (this.y - centre.y) * left.y
    const target = this.laneSide * LANE_OFFSET

    const effect = Math.min(1, Math.abs(this.speed) / 15)
    const maxShift = LANE_CHANGE_SPEED * effect * dt
    const shift = Math.max(-maxShift, Math.min(maxShift, target - offset))
    // How hard we're steering across lanes, -1 (left) to 1 (right), for the steering wheel
    this.laneSteer = maxShift > 0 ? -shift / (LANE_CHANGE_SPEED * dt) : 0

    return {
      x: this.x + d.dx * this.speed * dt + left.x * shift,
      y: this.y + d.dy * this.speed * dt + left.y * shift,
      angle: angleOf(this.heading)
    }
  }

  // The centre line of the road we're on, along our sideways axis
  #roadCentre() {
    return {
      x: Math.round(this.x / CELL) * CELL,
      y: Math.round(this.y / CELL) * CELL
    }
  }
}
