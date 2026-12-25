// The drug-smuggling operation, as described in the original manual:
//
//   An armoured supply car (red) arrives and circles the city centre.
//   Four blue delivery cars come in one at a time and park near the centre.
//   The armoured car meets each parked car and hands over the drugs ("Drugs exchanged"),
//   then carries on circling. Each delivery car then drives to its own hideout and
//   becomes undetectable ("Drug car in hiding"). After the fourth pickup the armoured
//   car makes for the edge of the city ("Armoured car running") and leaves.
//
//   Stop the delivery cars after their pickup but before they hide, and the armoured
//   car after the last handover but before it escapes. Bump them from behind at speed
//   (more than four bumps and they surrender), chase them into a dead end, or shoot
//   them (not the armoured car), which stops them but scores far less.
//
//   Drive past a delivery car waiting for its pickup and it'll drive off. Magenta hit
//   cars hunt you down and shoot if they pass on your right.

import { createRng, hashSeed } from '../core/rng.js'
import { rowName, columnName } from '../city/generator.js'

const DELIVERIES = 4
const BUMPS_TO_SURRENDER = 4 // "more than four bumps"
const EXCHANGE_TIME = 5
const FIRST_DELIVERY_DELAY = 10
const NEXT_DELIVERY_DELAY = 8
const WRECK_CLEAR_TIME = 6
const NEXT_CONSIGNMENT_DELAY = 12
const ALERT_DISTANCE = 26 // drive this close past a waiting car and it drives off
const PANIC_DISTANCE = 70 // fleeing cars this close to you start taking random turns
const DEAD_END_DISTANCE = 90 // cornered in a dead end with you this close: surrender
const HIT_CAR_FIRST = 35
const HIT_CAR_INTERVAL = 50
const HIT_CAR_LIFETIME = 75
const HIT_CAR_RETARGET = 3

const SCORES = {
  deliveryCaught: 1000,
  deliveryCaughtEarly: 300,
  deliveryShot: 250,
  deliveryShotEarly: 75,
  armouredCaught: 5000,
  armouredCaughtEarly: 1500,
  hitCarCaught: 600,
  hitCarShot: 400
}

const SPEEDS = { armoured: 46, delivery: 54, hit: 95 }

export class Mission {
  constructor(game) {
    this.game = game
    this.traffic = game.traffic
    this.city = game.city
    this.grid = game.city.grid
    this.rng = createRng(hashSeed(game.city.seed, game.city.index, 0x5a1))
    this.consignment = 0
    this.#planCentre()
    this.#startConsignment()
  }

  // --- set-up --------------------------------------------------------------

  #planCentre() {
    const { grid, city } = this
    const distances = grid.distancesFrom(city.centre)
    const deadEnds = new Set(city.deadEnds)

    // Junctions the armoured car circles between
    this.circleNodes = [...distances.entries()]
      .filter(([id, d]) => d >= 1 && d <= 2 && !deadEnds.has(id))
      .map(([id]) => id)

    // Places near the centre where a delivery car can park (and the armoured car pull in
    // in front of it): roads touching junctions next to the centre, clear of zebras
    const zebras = this.game.pedestrians.zebrasByEdge
    this.parkingSpots = []
    for (const edge of grid.edges) {
      if (!edge.present || zebras.has(edge.index)) continue
      if ((distances.get(edge.a) ?? 9) > 1 && (distances.get(edge.b) ?? 9) > 1) continue
      for (const [from, to] of [
        [edge.a, edge.b],
        [edge.b, edge.a]
      ]) {
        if (edge.oneWay === 0 || (edge.oneWay === 1 ? from === edge.a : from === edge.b)) {
          this.parkingSpots.push({ edge: edge.index, from, to, s: 44 })
        }
      }
    }
  }

  #startConsignment() {
    this.consignment++
    this.time = 0
    this.armoured = null
    this.armouredPending = true
    this.deliveries = []
    this.deliveriesSpawned = 0
    this.nextDeliveryAt = Infinity
    this.pickups = 0
    this.cancelled = false // the armoured car was stopped early: no more deliveries
    this.over = false
    this.restartAt = Infinity
    this.nextHitCarAt = HIT_CAR_FIRST
    this.results = { caught: 0, destroyed: 0, escaped: 0 }
    this.hideouts = this.rng.shuffle(this.city.hideouts.map((h) => h.node))
  }

  // --- each frame ----------------------------------------------------------

  update(dt) {
    this.time += dt
    const { traffic, game } = this
    const { lotus } = game

    if (this.armouredPending) this.#trySpawnArmoured()
    if (this.time >= this.nextDeliveryAt) this.#trySpawnDelivery()
    if (this.time >= this.nextHitCarAt) this.#trySpawnHitCar()
    if (this.faultPending !== undefined && this.time >= this.faultPending) {
      this.faultPending = undefined
      game.engineFault()
    }

    for (const event of traffic.events.splice(0)) this.#onTrafficEvent(event)

    for (const car of this.#active()) {
      const distance = Math.hypot(car.pose.x - lotus.x, car.pose.y - lotus.y)

      // Exchange in progress
      if (car.phase === 'exchanging' && this.time >= car.exchangeDoneAt) this.#finishExchange(car)

      // Drive past a waiting delivery car and it drives off
      if (car.role === 'delivery' && car.phase === 'waiting' && distance < ALERT_DISTANCE && Math.abs(lotus.speed) > 3) {
        this.#scare(car)
      }

      // Pulling out from the kerb, when the lane is clear
      if (car.wantsToLeave && this.traffic.unpark(car)) car.wantsToLeave = false

      // Fleeing cars panic when you're close; cornered in a dead end, they give up
      if (car.phase === 'running' || car.phase === 'leaving' || car.role === 'hit') {
        car.panic = distance < PANIC_DISTANCE
        if (car.state === 'junction' && car.turn.kind === 'uturn' && distance < DEAD_END_DISTANCE) this.#surrender(car)
      }

      if (car.role === 'hit') this.#updateHitCar(car, dt, distance)
    }

    // Clear away wrecks and surrendered cars after a while
    for (const car of traffic.cars) {
      if (car.removeAt !== undefined && this.time >= car.removeAt) traffic.remove(car)
    }

    if (!this.over && this.#consignmentFinished()) this.#endConsignment()
    if (this.over && this.time >= this.restartAt) this.#startConsignment()
  }

  // Smugglers currently in play (with their pose, for convenience)
  #active() {
    return this.traffic.cars
      .filter((car) => car.role !== 'civilian' && !car.resolved)
      .map((car) => Object.assign(car, { pose: this.traffic.pose(car) }))
  }

  #consignmentFinished() {
    if (this.armouredPending || (this.armoured && !this.armoured.resolved)) return false
    if (!this.cancelled && this.deliveriesSpawned < DELIVERIES) return false
    return this.deliveries.every((car) => car.resolved)
  }

  #endConsignment() {
    this.over = true
    this.restartAt = this.time + NEXT_CONSIGNMENT_DELAY
    const { caught, destroyed } = this.results
    this.game.say(`CONSIGNMENT OVER: ${caught} CAUGHT ${destroyed} STOPPED`, { seconds: 6 })
    // The hit men go home too
    for (const car of this.traffic.cars) {
      if (car.role === 'hit' && !car.resolved) this.#sendToExit(car)
    }
  }

  // --- the armoured car ----------------------------------------------------

  #trySpawnArmoured() {
    const car = this.traffic.addAtEntrance(this.rng.pick(this.city.entries), {
      role: 'armoured',
      cruise: SPEEDS.armoured,
      ignoreLights: true,
      model: 'van',
      bumps: 0
    })
    if (!car) return
    this.armoured = car
    this.armouredPending = false
    car.phase = 'circling'
    this.#circle(car)
    this.game.say(`ARMOURED CAR SEEN ON ${this.#street(car)}`, { seconds: 4 })
    this.nextDeliveryAt = this.time + FIRST_DELIVERY_DELAY
  }

  #circle(car) {
    const options = this.circleNodes.filter((id) => id !== car.to && id !== car.goal)
    this.traffic.setGoal(car, { node: options.length ? this.rng.pick(options) : this.city.centre })
  }

  // Head for the waiting delivery car and pull in just in front of it
  #meet(armoured, delivery) {
    armoured.phase = 'meeting'
    armoured.meeting = delivery
    const spot = delivery.spot
    this.traffic.setGoal(armoured, { park: { ...spot, s: spot.s + 17 } })
  }

  // --- delivery cars -------------------------------------------------------

  #trySpawnDelivery() {
    if (this.cancelled || this.deliveriesSpawned >= DELIVERIES) {
      this.nextDeliveryAt = Infinity
      return
    }
    const car = this.traffic.addAtEntrance(this.rng.pick(this.city.entries), {
      role: 'delivery',
      cruise: SPEEDS.delivery,
      ignoreLights: true,
      model: 'saloon',
      bumps: 0,
      hasDrugs: false
    })
    if (!car) return
    this.deliveriesSpawned++
    this.deliveries.push(car)
    this.nextDeliveryAt = Infinity // the next one comes once this one is done waiting
    car.phase = 'arriving'
    car.hideout = this.hideouts[(this.deliveriesSpawned - 1) % this.hideouts.length]
    car.spot = this.rng.pick(this.parkingSpots)
    this.traffic.setGoal(car, { park: car.spot })
    this.game.say(`DRUG CAR SEEN ON ${this.#street(car)}`, { seconds: 4 })
  }

  #finishExchange(armoured) {
    const delivery = armoured.meeting
    armoured.meeting = null
    this.pickups++
    this.game.say('DRUGS EXCHANGED', { seconds: 3 })

    if (delivery && !delivery.resolved) {
      delivery.hasDrugs = true
      this.#runFor(delivery, delivery.hideout)
    }

    armoured.wantsToLeave = true
    if (this.pickups >= DELIVERIES) {
      armoured.phase = 'leaving'
      this.#sendToExit(armoured)
      this.game.say('ARMOURED CAR RUNNING', { seconds: 4 })
    } else {
      armoured.phase = 'circling'
      this.#circle(armoured)
    }
    this.nextDeliveryAt = this.time + NEXT_DELIVERY_DELAY
  }

  // You drove past a waiting delivery car: it gives up on the pickup and goes to ground
  #scare(car) {
    this.game.say('DRUG CAR DRIVES OFF', { seconds: 3 })
    this.#runFor(car, car.hideout)
    const armoured = this.armoured
    if (armoured && armoured.meeting === car && !armoured.resolved) {
      armoured.meeting = null
      if (armoured.state === 'parked') armoured.wantsToLeave = true
      armoured.phase = 'circling'
      this.#circle(armoured)
    }
    this.nextDeliveryAt = this.time + NEXT_DELIVERY_DELAY
  }

  #runFor(car, node) {
    car.phase = 'running'
    car.wantsToLeave = car.state === 'parked'
    this.traffic.setGoal(car, { node })
  }

  #sendToExit(car) {
    // Leave by whichever entrance is furthest from the Lotus
    const { lotus } = this.game
    let best = this.city.entries[0]
    let bestDistance = -1
    for (const entry of this.city.entries) {
      const { x, y } = this.grid.nodeXY(entry.node)
      const distance = Math.hypot(x * 100 - lotus.x, y * 100 - lotus.y)
      if (distance > bestDistance) {
        bestDistance = distance
        best = entry
      }
    }
    car.exitNode = best.node
    if (car.state === 'parked') car.wantsToLeave = true
    this.traffic.setGoal(car, { node: best.node })
  }

  // --- traffic events --------------------------------------------------------

  #onTrafficEvent({ type, car }) {
    if (car.resolved) return

    if (type === 'parked') {
      if (car.role === 'delivery' && car.phase === 'arriving' && this.cancelled) {
        this.#runFor(car, car.hideout)
      } else if (car.role === 'delivery' && car.phase === 'arriving') {
        car.phase = 'waiting'
        const armoured = this.armoured
        if (armoured && !armoured.resolved && armoured.phase === 'circling') this.#meet(armoured, car)
      } else if (car.role === 'armoured' && car.phase === 'meeting') {
        car.phase = 'exchanging'
        car.exchangeDoneAt = this.time + EXCHANGE_TIME
        if (car.meeting) car.meeting.phase = 'exchanging'
      }
      return
    }

    // Arrived at the junction it was heading for
    if (car.role === 'armoured') {
      if (car.phase === 'leaving' && car.to === car.exitNode) {
        this.#resolve(car, 'escaped')
        this.game.say('ARMOURED CAR ESCAPED', { seconds: 4 })
      } else if (car.phase === 'circling') {
        // Is someone waiting for us? Otherwise keep circling
        const waiting = this.deliveries.find((d) => !d.resolved && d.phase === 'waiting')
        if (waiting) this.#meet(car, waiting)
        else this.#circle(car)
      }
    } else if (car.role === 'delivery' && car.phase === 'running' && car.to === car.hideout) {
      this.#resolve(car, 'escaped')
      this.game.say('DRUG CAR IN HIDING', { seconds: 4 })
    } else if (car.role === 'hit') {
      if (car.exitNode !== undefined && car.to === car.exitNode) this.#resolve(car, 'gone')
      else this.#huntLotus(car)
    }
  }

  // --- stopping smugglers ------------------------------------------------------

  // The Lotus ran into a smuggler. Only a bump from behind at speed counts, and not if
  // the car is just sitting in a queue.
  onBump(car, closingSpeed) {
    if (car.resolved || car.state === 'parked') return
    const pose = this.traffic.pose(car)
    const { lotus } = this.game
    const fromBehind = (pose.x - lotus.x) * Math.cos(pose.angle) + (pose.y - lotus.y) * Math.sin(pose.angle) > 0
    if (!fromBehind || closingSpeed < 6 || car.speed < 2) return

    car.bumps++
    if (car.bumps > BUMPS_TO_SURRENDER) this.#surrender(car)
    else this.game.say(`${this.#name(car)} BUMPED ${car.bumps}`, { seconds: 1.5 })
  }

  // A bullet hit a smuggler. Everything but the armoured car stops when shot.
  onShot(car) {
    if (car.resolved || car.role === 'armoured') return false
    this.traffic.park(car)
    car.wreck = true
    this.#resolve(car, 'destroyed')
    car.removeAt = this.time + WRECK_CLEAR_TIME

    if (car.role === 'delivery') {
      this.#award(car.hasDrugs ? SCORES.deliveryShot : SCORES.deliveryShotEarly)
      this.game.say('DRUG CAR STOPPED', { seconds: 3 })
      this.#afterDeliveryStopped(car)
    } else {
      this.#award(SCORES.hitCarShot)
      this.game.say('HIT CAR DESTROYED', { seconds: 3 })
    }
    return true
  }

  #surrender(car) {
    if (car.resolved) return
    this.traffic.park(car)
    car.surrendered = true
    this.#resolve(car, 'caught')
    car.removeAt = this.time + WRECK_CLEAR_TIME

    if (car.role === 'delivery') {
      this.#award(car.hasDrugs ? SCORES.deliveryCaught : SCORES.deliveryCaughtEarly)
      this.game.say('DRUG CAR SURRENDERS', { seconds: 4 })
      this.#afterDeliveryStopped(car)
    } else if (car.role === 'armoured') {
      const early = this.pickups < DELIVERIES
      this.#award(early ? SCORES.armouredCaughtEarly : SCORES.armouredCaught)
      this.game.say('ARMOURED CAR SURRENDERS', { seconds: 4 })
      if (early) {
        // No supplier, no more deliveries; anyone waiting gives up
        this.cancelled = true
        for (const delivery of this.deliveries) {
          if (!delivery.resolved && delivery.phase !== 'running') this.#runFor(delivery, delivery.hideout)
        }
      }
    } else {
      this.#award(SCORES.hitCarCaught)
      this.game.say('HIT CAR SURRENDERS', { seconds: 3 })
    }
  }

  #afterDeliveryStopped(car) {
    const armoured = this.armoured
    if (armoured && armoured.meeting === car && !armoured.resolved) {
      armoured.meeting = null
      if (armoured.state === 'parked') armoured.wantsToLeave = true
      armoured.phase = 'circling'
      this.#circle(armoured)
    }
    if (!car.hasDrugs) this.nextDeliveryAt = Math.min(this.nextDeliveryAt, this.time + NEXT_DELIVERY_DELAY)
  }

  #resolve(car, outcome) {
    car.resolved = outcome
    car.panic = false
    if (outcome === 'caught') this.results.caught++
    else if (outcome === 'destroyed') this.results.destroyed++
    else if (outcome === 'escaped') {
      this.results.escaped++
      this.traffic.remove(car)
    } else if (outcome === 'gone') this.traffic.remove(car)
  }

  #award(points) {
    this.game.score += points
  }

  // --- hit cars ----------------------------------------------------------------

  #trySpawnHitCar() {
    if (this.over || this.traffic.cars.some((car) => car.role === 'hit' && !car.resolved)) {
      this.nextHitCarAt = this.time + 10
      return
    }
    const car = this.traffic.addAtEntrance(this.rng.pick(this.city.entries), {
      role: 'hit',
      cruise: SPEEDS.hit,
      ignoreLights: true,
      model: 'saloon',
      bumps: 0,
      shotCooldown: 4
    })
    if (!car) return
    car.phase = 'hunting'
    car.leaveAt = this.time + HIT_CAR_LIFETIME
    car.retargetAt = 0
    this.nextHitCarAt = this.time + HIT_CAR_INTERVAL
    this.#huntLotus(car)
  }

  #huntLotus(car) {
    const { lotus } = this.game
    const x = Math.max(0, Math.min(this.grid.width - 1, Math.round(lotus.x / 100)))
    const y = Math.max(0, Math.min(this.grid.height - 1, Math.round(lotus.y / 100)))
    let node = this.grid.nodeId(x, y)
    if (!this.grid.isActive(node)) node = this.city.centre
    this.traffic.setGoal(car, { node })
    car.retargetAt = this.time + HIT_CAR_RETARGET
  }

  #updateHitCar(car, dt, distance) {
    car.shotCooldown -= dt
    if (car.phase === 'hunting') {
      if (this.time >= car.leaveAt) {
        car.phase = 'leaving'
        this.#sendToExit(car)
      } else if (this.time >= car.retargetAt) this.#huntLotus(car)
    }

    // Passing on your right? Its passenger shoots.
    const { lotus } = this.game
    if (car.shotCooldown > 0 || distance > 24 || car.state === 'parked') return
    const dx = car.pose.x - lotus.x
    const dy = car.pose.y - lotus.y
    const along = dx * Math.cos(lotus.angle) + dy * Math.sin(lotus.angle)
    const right = -dx * Math.sin(lotus.angle) + dy * Math.cos(lotus.angle)
    if (right > 4 && right < 22 && Math.abs(along) < 9) {
      car.shotCooldown = 7
      this.game.say('BANG!', { seconds: 1.5, alert: true, sound: 'bang' })
      if (this.rng.chance(0.55)) {
        this.game.lotus.incapacitate(1.6, this.rng.chance(0.5) ? 1 : -1)
        this.game.stats.timesShot++
        this.game.say('LOTUS INCAPACITATED', { seconds: 3, alert: true })
        if (this.rng.chance(0.6)) this.faultPending = this.time + 2 // "a stray bullet can cause engine fault"
      }
    }
  }

  // --- naming -------------------------------------------------------------------

  #name(car) {
    return car.role === 'armoured' ? 'ARMOURED CAR' : car.role === 'hit' ? 'HIT CAR' : 'DRUG CAR'
  }

  #street(car) {
    const { x, y } = this.grid.nodeXY(car.from)
    return car.edge.axis === 'h' ? rowName(y) : columnName(x)
  }

  // For the map and the dashboard
  get smugglers() {
    return this.traffic.cars.filter((car) => car.role !== 'civilian')
  }
}
