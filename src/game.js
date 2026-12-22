// One city in play: its traffic, the Lotus, and the rules that connect them.

import { Traffic } from './traffic/traffic.js'
import { Lotus } from './player/lotus.js'
import { RoadMap } from './city/roadMap.js'
import { rectCorners, rectsOverlap } from './core/collision.js'
import { lightState } from './city/trafficLights.js'
import { axisOf } from './city/geometry.js'
import { CAR_LENGTH, CAR_WIDTH } from './traffic/traffic.js'
import { Pedestrians, PEDESTRIAN_SIZE, ZEBRA_HALF_WIDTH } from './pedestrians/pedestrians.js'
import { ROAD_WIDTH } from './city/geometry.js'

const PEDESTRIAN_DENSITY = 0.5 // pedestrians per road segment

// Penalty points, provisional until scoring is settled
const PENALTIES = { carsHit: 50, redsRun: 20, kerbHits: 10, pedestriansHit: 100, zebrasIgnored: 25 }

export class Game {
  constructor(city, trafficCount) {
    this.city = city
    this.roadMap = new RoadMap(city)
    this.lotus = new Lotus(city)
    this.traffic = new Traffic(city, 0)
    this.traffic.player = this.lotus
    const roads = city.grid.edges.filter((edge) => edge.present).length
    this.pedestrians = new Pedestrians(city, Math.round(roads * PEDESTRIAN_DENSITY))
    this.traffic.zebrasByEdge = this.pedestrians.zebrasByEdge
    this.traffic.setCount(trafficCount)
    this.lightsByNode = new Map(city.lights.map((light) => [light.node, light]))

    this.stats = { kerbHits: 0, carsHit: 0, redsRun: 0, pedestriansHit: 0, zebrasIgnored: 0 }
    this.zebraIgnored = null // the busy crossing we're currently driving over, if any
    this.lastJunction = null
    this.message = null // { text, until, alert } shown on the dashboard
  }

  get penalty() {
    return Object.entries(PENALTIES).reduce((sum, [stat, points]) => sum + this.stats[stat] * points, 0)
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
    this.pedestrians.update(dt, this.traffic, this.lotus)
    this.#checkPedestrians()
    this.traffic.update(dt)
  }

  #checkPedestrians() {
    const { lotus, pedestrians } = this
    const moving = Math.abs(lotus.speed) > 1

    // Knocking someone down
    if (moving) {
      for (const person of pedestrians.people) {
        if (person.state !== 'crossing') continue
        const pose = pedestrians.pose(person)
        const body = { ...pose, length: PEDESTRIAN_SIZE, width: PEDESTRIAN_SIZE }
        if (rectsOverlap(lotus.rect, body)) {
          pedestrians.knockDown(person, lotus)
          this.stats.pedestriansHit++
          this.say('PEDESTRIAN KNOCKED DOWN!', { alert: true, seconds: 3 })
          break
        }
      }
    }

    // Driving over a crossing while someone is on it
    let onBusyZebra = null
    for (const zebra of pedestrians.zebras) {
      if (!zebra.busy) continue
      const along = zebra.axis === 'h' ? Math.abs(lotus.x - zebra.x) : Math.abs(lotus.y - zebra.y)
      const across = zebra.axis === 'h' ? Math.abs(lotus.y - zebra.y) : Math.abs(lotus.x - zebra.x)
      if (along < ZEBRA_HALF_WIDTH + 2 && across < ROAD_WIDTH / 2) onBusyZebra = zebra
    }
    if (onBusyZebra && moving && onBusyZebra !== this.zebraIgnored) {
      this.stats.zebrasIgnored++
      this.say('GIVE WAY AT THE CROSSING!', { alert: true })
    }
    this.zebraIgnored = onBusyZebra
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
