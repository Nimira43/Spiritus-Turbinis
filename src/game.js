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
import { Mission } from './mission/mission.js'

const BULLET_SPEED = 420
const BULLET_LIFE = 0.5
const FIRE_COOLDOWN = 0.3

const PEDESTRIAN_DENSITY = 0.5 // pedestrians per road segment

// The car's condition, from the original manual: fuel (E to F) and engine temperature
// (C to H). A stray bullet can cause an engine fault: the engine misfires and the
// temperature climbs until it over-heats and finally seizes, unless you reach a garage
// and park beside it, which also refuels the tank (slowly).
const LOTUS_CARS = 4 // "You get four Lotus cars per game"
const FUEL_IDLE = 0.0004 // tank fraction per second with the engine ticking over
const FUEL_PER_SPEED = 0.000034 // plus this much per unit of speed: about 6 minutes of normal driving
const FUEL_LOW = 0.15
const REFUEL_RATE = 0.07 // per second beside a garage: about 14 seconds from empty
const REPAIR_TIME = 3 // seconds beside a garage to fix an engine fault
const GARAGE_REACH = 12 // how close to the pumps counts as "beside the garage"
const TEMP_NORMAL = 0.3
const TEMP_SPEED = 0.25 // runs a little warmer flat out
const FAULT_HEAT = 0.011 // per second with a fault, plus more the harder you drive
const FAULT_HEAT_PER_SPEED = 0.00006
const OVERHEAT_AT = 0.8
const CRASH_SPEED = 130 // hitting something faster than this (about 98 mph) wrecks the car
const REPLACE_DELAY = 2.5 // seconds before a replacement Lotus arrives

// Penalty points, provisional until scoring is settled
const PENALTIES = {
  carsHit: 50,
  redsRun: 20,
  kerbHits: 10,
  pedestriansHit: 100,
  zebrasIgnored: 25,
  innocentsShot: 50
}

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

    this.stats = { kerbHits: 0, carsHit: 0, redsRun: 0, pedestriansHit: 0, zebrasIgnored: 0, innocentsShot: 0, timesShot: 0 }
    this.score = 0
    this.sounds = [] // sound effects for main.js to play: 'shot', 'crash', 'bang', 'chime'...
    this.bullets = []
    this.fireCooldown = 0
    this.mission = new Mission(this)
    this.zebraIgnored = null // the busy crossing we're currently driving over, if any
    this.lastJunction = null
    this.message = null // { text, until, alert } shown on the dashboard

    this.carsLeft = LOTUS_CARS
    this.over = false // game over: all four cars lost
    this.replaceAt = null // a lost car is replaced at this time
    this.warned = {} // one-off warnings already given for the current car
    this.repairTime = 0
    this.misfireIn = 1
    this.misfireFor = 0
    this.garageSpots = city.garages.map((garage) => {
      const edge = city.grid.edges[garage.edge]
      const a = city.grid.nodeXY(edge.a)
      const b = city.grid.nodeXY(edge.b)
      const side = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[garage.side]
      // The kerb in front of the pumps
      return {
        x: ((a.x + b.x) / 2) * 100 + side[0] * (ROAD_WIDTH / 2 - 4),
        y: ((a.y + b.y) / 2) * 100 + side[1] * (ROAD_WIDTH / 2 - 4)
      }
    })
  }

  // A stray bullet's damage
  engineFault() {
    if (this.lotus.engine !== 'ok' || this.lotus.dead) return
    this.lotus.engine = 'fault'
    this.say('ENGINE FAULT', { alert: true, seconds: 3 })
  }

  get nearGarage() {
    const { lotus } = this
    return this.garageSpots.some((spot) => Math.hypot(spot.x - lotus.x, spot.y - lotus.y) < GARAGE_REACH)
  }

  get penalty() {
    return Object.entries(PENALTIES).reduce((sum, [stat, points]) => sum + this.stats[stat] * points, 0)
  }

  // Show a message on the dashboard. HQ messages chime, alerts beep; `sound` overrides.
  say(text, { seconds = 2, alert = false, sound } = {}) {
    this.message = { text, until: this.traffic.time + seconds, alert }
    const effect = sound !== undefined ? sound : alert ? 'alert' : seconds >= 3 ? 'chime' : null
    if (effect) this.sounds.push(effect)
  }

  update(dt, input) {
    const speedBefore = this.lotus.speed
    const hit = this.lotus.update(dt, input, (rect) => this.#blocked(rect))
    if (hit?.kind === 'car' && hit.car.role !== 'civilian') {
      // Ramming a smuggler is the job, not a crash
      this.mission.onBump(hit.car, speedBefore - hit.car.speed)
      this.lotus.speed = Math.min(speedBefore, hit.car.speed) * 0.6
    } else if (hit?.kind === 'kerb') {
      this.stats.kerbHits++
      this.say('MIND THE KERB!', { alert: true, sound: 'crash' })
    } else if (hit?.kind === 'car') {
      this.stats.carsHit++
      this.say('CRASH! INNOCENT CAR HIT', { alert: true, sound: 'crash' })
    }
    if (hit?.kind === 'car' && hit.car.role !== 'civilian') this.sounds.push('crash')
    // Hitting something hard at speed wrecks the car
    const crashedHard = hit && (hit.kind === 'kerb' || hit.car.role === 'civilian') && Math.abs(speedBefore) > CRASH_SPEED
    if (crashedHard) this.#loseCar('LOTUS CRASHED')

    this.#updateCar(dt)

    this.#checkRedLight()
    this.pedestrians.update(dt, this.traffic, this.lotus)
    this.#checkPedestrians()
    this.traffic.update(dt)
    this.mission.update(dt)

    this.fireCooldown = Math.max(0, this.fireCooldown - dt)
    if (input.firePressed && this.fireCooldown === 0 && this.lotus.disabledFor <= 0 && !this.lotus.dead) this.#fire()
    this.#updateBullets(dt)
  }

  // Fuel, temperature, faults, garages, and replacing lost cars
  #updateCar(dt) {
    const { lotus } = this
    const time = this.traffic.time

    if (this.replaceAt !== null) {
      if (time >= this.replaceAt) this.#replaceCar()
      return
    }
    if (lotus.dead) return

    const speed = Math.abs(lotus.speed)

    // Fuel
    if (lotus.engine !== 'seized' && lotus.fuel > 0) {
      lotus.fuel = Math.max(0, lotus.fuel - (FUEL_IDLE + speed * FUEL_PER_SPEED) * dt)
    }
    if (lotus.fuel < FUEL_LOW && !this.warned.fuelLow) {
      this.warned.fuelLow = true
      this.say('FUEL LOW', { alert: true, seconds: 3 })
    }
    if (lotus.fuel === 0) {
      if (!this.warned.empty) {
        this.warned.empty = true
        this.say('OUT OF FUEL', { alert: true, seconds: 3 })
      }
      if (speed < 0.5 && !this.nearGarage) this.#loseCar('LOTUS ABANDONED - NO FUEL')
    }

    // Engine temperature, and what a fault does to it
    if (lotus.engine === 'ok') {
      const target = TEMP_NORMAL + TEMP_SPEED * Math.min(1, speed / 200)
      lotus.temperature += (target - lotus.temperature) * Math.min(1, dt * 0.25)
      lotus.power = 1
    } else if (lotus.engine === 'fault') {
      lotus.temperature = Math.min(1, lotus.temperature + (FAULT_HEAT + speed * FAULT_HEAT_PER_SPEED) * dt)
      // Misfiring: reduced power, with the odd moment of none at all
      this.misfireIn -= dt
      if (this.misfireIn <= 0) {
        this.misfireFor = 0.15 + Math.random() * 0.25
        this.misfireIn = 0.8 + Math.random() * 1.6
      }
      this.misfireFor -= dt
      lotus.power = this.misfireFor > 0 ? 0 : 0.6
      if (lotus.temperature >= OVERHEAT_AT && !this.warned.hot) {
        this.warned.hot = true
        this.say('ENGINE OVER-HEATING', { alert: true, seconds: 3 })
      }
      if (lotus.temperature >= 1) {
        lotus.engine = 'seized'
        lotus.power = 0
        this.say('ENGINE SEIZED', { alert: true, seconds: 3 })
      }
    }
    if (lotus.engine === 'seized' && speed < 0.5) this.#loseCar('ENGINE SEIZED - LOTUS LOST')

    // Parked beside a garage: refuel, and mend a faulty engine
    if (speed < 1 && this.nearGarage && lotus.engine !== 'seized') {
      if (lotus.fuel < 1) {
        lotus.fuel = Math.min(1, lotus.fuel + REFUEL_RATE * dt)
        if (!this.message || this.message.until < time || this.message.text === 'REFUELLING') {
          this.say(lotus.fuel >= 1 ? 'TANK FULL' : 'REFUELLING', { seconds: 0.5 })
        }
        if (lotus.fuel > 0.3) this.warned.fuelLow = false
        this.warned.empty = false
      }
      if (lotus.engine === 'fault') {
        this.repairTime += dt
        if (this.repairTime >= REPAIR_TIME) {
          lotus.engine = 'ok'
          lotus.power = 1
          this.warned.hot = false
          this.repairTime = 0
          this.say('ENGINE REPAIRED', { seconds: 3 })
        }
      }
    } else {
      this.repairTime = 0
    }
  }

  #loseCar(reason) {
    if (this.lotus.dead) return
    this.lotus.dead = true
    this.lotus.speed = 0
    this.say(reason, { alert: true, seconds: REPLACE_DELAY + 0.5 })
    this.replaceAt = this.traffic.time + REPLACE_DELAY
  }

  #replaceCar() {
    this.replaceAt = null
    this.carsLeft--
    if (this.carsLeft <= 0) {
      this.over = true
      this.say('GAME OVER', { seconds: 9999, sound: 'gameOver' })
      return
    }
    this.lotus.reset()
    this.warned = {}
    this.repairTime = 0
    this.say(this.carsLeft === 1 ? 'LAST LOTUS!' : `NEW LOTUS - ${this.carsLeft} CARS LEFT`, { seconds: 3 })
  }

  #fire() {
    const { lotus } = this
    const cos = Math.cos(lotus.angle)
    const sin = Math.sin(lotus.angle)
    const muzzle = lotus.rect.length / 2 + 1
    this.bullets.push({
      x: lotus.x + cos * muzzle,
      y: lotus.y + sin * muzzle,
      vx: cos * (BULLET_SPEED + Math.max(0, lotus.speed)),
      vy: sin * (BULLET_SPEED + Math.max(0, lotus.speed)),
      life: BULLET_LIFE
    })
    this.fireCooldown = FIRE_COOLDOWN
    this.sounds.push('shot')
  }

  #updateBullets(dt) {
    const steps = 3
    for (const bullet of this.bullets) {
      for (let i = 0; i < steps && bullet.life > 0; i++) {
        bullet.px = bullet.x
        bullet.py = bullet.y
        bullet.x += (bullet.vx * dt) / steps
        bullet.y += (bullet.vy * dt) / steps
        if (!this.roadMap.isOnRoad(bullet.x, bullet.y)) bullet.life = 0 // into a wall
        else this.#bulletHits(bullet)
      }
      bullet.life -= dt
    }
    this.bullets = this.bullets.filter((bullet) => bullet.life > 0)
  }

  #bulletHits(bullet) {
    const point = { x: bullet.x, y: bullet.y, angle: 0, length: 0.6, width: 0.6 }
    for (const car of this.traffic.cars) {
      const pose = this.traffic.pose(car)
      if (Math.abs(pose.x - bullet.x) > 9 || Math.abs(pose.y - bullet.y) > 9) continue
      if (!rectsOverlap(point, { ...pose, length: CAR_LENGTH, width: CAR_WIDTH })) continue
      bullet.life = 0
      if (car.role === 'civilian') {
        this.stats.innocentsShot++
        this.say('INNOCENT CAR SHOT!', { alert: true })
      } else if (car.role === 'armoured') {
        this.say('ARMOURED CAR - NO EFFECT', { seconds: 1.5 })
      } else if (!car.resolved) {
        this.mission.onShot(car)
      }
      return
    }
    for (const person of this.pedestrians.people) {
      if (person.state !== 'crossing') continue
      const pose = this.pedestrians.pose(person)
      if (Math.hypot(pose.x - bullet.x, pose.y - bullet.y) > PEDESTRIAN_SIZE) continue
      bullet.life = 0
      this.pedestrians.knockDown(person, this.lotus)
      this.stats.pedestriansHit++
      this.say('PEDESTRIAN SHOT!', { alert: true, seconds: 3 })
      return
    }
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

  // "Reset car": put the Lotus back on the nearest bit of road, in the near-side lane,
  // facing along the street the way it was most nearly pointing. For when a corner
  // goes wrong and the car is wedged.
  resetCar() {
    const { lotus, city } = this
    if (lotus.dead || this.over) return
    const { grid } = city
    let best = null

    for (const edge of grid.edges) {
      if (!edge.present) continue
      const a = grid.nodeXY(edge.a)
      const b = grid.nodeXY(edge.b)
      const ax = a.x * 100
      const ay = a.y * 100
      const bx = b.x * 100
      const by = b.y * 100
      // Nearest point on the road's centre line, kept clear of the junctions
      const t = Math.max(0.25, Math.min(0.75, ((lotus.x - ax) * (bx - ax) + (lotus.y - ay) * (by - ay)) / 10000))
      const x = ax + (bx - ax) * t
      const y = ay + (by - ay) * t
      const distance = Math.hypot(lotus.x - x, lotus.y - y)
      if (!best || distance < best.distance) best = { edge, x, y, distance }
    }
    if (!best) return

    // Which way along the road is closest to how the car was pointing?
    const along = best.edge.axis === 'h' ? ['E', 'W'] : ['S', 'N']
    const angles = { E: 0, S: Math.PI / 2, W: Math.PI, N: -Math.PI / 2 }
    const diff = (dir) => Math.abs(Math.atan2(Math.sin(lotus.angle - angles[dir]), Math.cos(lotus.angle - angles[dir])))
    const heading = diff(along[0]) <= diff(along[1]) ? along[0] : along[1]

    // Near-side lane, nudged along the road if a car is sitting there
    const left = { E: [0, -1], W: [0, 1], S: [1, 0], N: [-1, 0] }[heading]
    const forward = { E: [1, 0], W: [-1, 0], S: [0, 1], N: [0, -1] }[heading]
    let x = best.x + left[0] * 7
    let y = best.y + left[1] * 7
    for (let tries = 0; tries < 6; tries++) {
      const clear = this.traffic.cars.every((car) => {
        const pose = this.traffic.pose(car)
        return Math.hypot(pose.x - x, pose.y - y) > CAR_LENGTH + 2
      })
      if (clear) break
      x += forward[0] * 6
      y += forward[1] * 6
    }

    Object.assign(lotus, {
      x,
      y,
      heading,
      angle: angles[heading],
      speed: 0,
      swing: null,
      laneSide: 1,
      disabledFor: 0,
      touching: null
    })
    this.say('LOTUS RESET', { seconds: 2, sound: 'chime' })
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
