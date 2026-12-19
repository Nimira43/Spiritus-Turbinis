// One city in play: its traffic, the Lotus, and the rules that connect them.

import { Traffic } from './traffic/traffic.js'
import { Lotus } from './player/lotus.js'
import { RoadMap } from './city/roadMap.js'
import { rectCorners, rectsOverlap } from './core/collision.js'
import { lightState } from './city/trafficLights.js'
import { axisOf } from './city/geometry.js'
import { CAR_LENGTH, CAR_WIDTH } from './traffic/traffic.js'

export class Game {
  constructor(city, trafficCount) {
    this.city = city
    this.roadMap = new RoadMap(city)
    this.lotus = new Lotus(city)
    this.traffic = new Traffic(city, 0)
    this.traffic.player = this.lotus
    this.traffic.setCount(trafficCount)
    this.lightsByNode = new Map(city.lights.map((light) => [light.node, light]))

    this.stats = { kerbHits: 0, carsHit: 0, redsRun: 0 }
    this.lastJunction = null
    this.message = null // { text, until, alert } shown on the dashboard
  }

  say(text, { seconds = 2, alert = false } = {}) {
    this.message = { text, until: this.traffic.time + seconds, alert }
  }

  update(dt, input) {
    const hit = this.lotus.update(dt, input, (rect) => this.#blocked(rect))
    if (hit?.kind === 'kerb') {
      this.stats.kerbHits++
      this.say('MIND THE KERB!', { alert: true })
    }
    if (hit?.kind === 'car') {
      this.stats.carsHit++
      this.say('CRASH! INNOCENT CAR HIT', { alert: true })
    }

    this.#checkRedLight()
    this.traffic.update(dt)
  }

  restartLotus() {
    this.lotus.reset()
    this.lastJunction = null
  }

  // What would the Lotus hit in this pose?
  #blocked(rect) {
    // A slightly inset footprint, so brushing the kerb line isn't a crash
    const footprint = { ...rect, length: rect.length - 1, width: rect.width - 1 }
    if (!rectCorners(footprint).every((c) => this.roadMap.isOnRoad(c.x, c.y))) return { kind: 'kerb' }

    const current = this.lotus.rect
    for (const car of this.traffic.cars) {
      const pose = this.traffic.pose(car)
      const other = { ...pose, length: CAR_LENGTH, width: CAR_WIDTH }
      if (Math.abs(pose.x - rect.x) > 20 || Math.abs(pose.y - rect.y) > 20) continue
      if (!rectsOverlap(rect, other)) continue
      // Already touching? Let the Lotus move if it's moving away
      if (rectsOverlap(current, other)) {
        const before = Math.hypot(current.x - pose.x, current.y - pose.y)
        const after = Math.hypot(rect.x - pose.x, rect.y - pose.y)
        if (after >= before) continue
      }
      return { kind: 'car', car }
    }
    return null
  }

  // Count each time the Lotus drives into a junction against a red light
  #checkRedLight() {
    const junction = this.roadMap.junctionAt(this.lotus.x, this.lotus.y)
    if (junction !== null && junction !== this.lastJunction && !this.lotus.swing) {
      const light = this.lightsByNode.get(junction)
      if (light) {
        const state = lightState(light, this.traffic.time)
        const signal = axisOf(this.lotus.heading) === 'ns' ? state.ns : state.ew
        if (signal === 'red' && Math.abs(this.lotus.speed) > 1) {
          this.stats.redsRun++
          this.say('RED LIGHT JUMPED!', { alert: true })
        }
      }
    }
    this.lastJunction = junction
  }
}
