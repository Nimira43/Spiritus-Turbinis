// The chase view: the street seen from just behind and above the Lotus (the default),
// or from the driver's seat with the cockpit around you, as in the original.
// Everything is drawn at the Spectrum's own resolution (256x192) and then scaled up
// by a whole number, so every pixel stays hard-edged.

import { makeCamera, drawPolygon, tracePolygon, depthOf, projectPoint } from './projector.js'
import { CityScene } from './cityScene.js'
import { CHASE_PALETTE as PAL } from './chasePalette.js'
import { drawPixelText } from './pixelText.js'
import { drawVehicle } from './vehicleRenderer.js'
import { trafficModelFor } from './vehicleModels.js'
import { drawCockpit, COCKPIT_VIEW_BOTTOM } from './cockpit.js'
import { drawMap } from './mapView.js'
import { lightState } from '../city/trafficLights.js'
import { CAR_LENGTH, CAR_WIDTH } from '../traffic/traffic.js'
import { LOTUS_LENGTH, LOTUS_WIDTH } from '../player/lotus.js'

const SCREEN_W = 256
const SCREEN_H = 192
const VIEW_H = 132 // behind-the-car view: the street; the dashboard fills the rest

const CAMERA_BACK = 24
const CAMERA_MIN_BACK = 5
const CAMERA_HEIGHT = 10.5
const FOCAL = 150
const HORIZON = 48

// Cockpit view: the driver sits on the right (it's a British car), eyes low in a low car
const DRIVER_FORWARD = 0.5
const DRIVER_RIGHT = 1.2
const DRIVER_EYE = 3.1
const COCKPIT_HORIZON = 62

const DRAW_DISTANCE = 460
const WINDOW_DISTANCE = 240
const MARKING_DISTANCE = 220

const TRAFFIC_SIZE = { length: CAR_LENGTH, width: CAR_WIDTH }
const LOTUS_SIZE = { length: LOTUS_LENGTH, width: LOTUS_WIDTH }

export class ChaseView {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.screen = document.createElement('canvas')
    this.screen.width = SCREEN_W
    this.screen.height = SCREEN_H
    this.g = this.screen.getContext('2d')
    this.game = null
    this.scene = null
    this.cameraBack = CAMERA_BACK
    this.cockpit = false // false: behind the car (default); true: driver's seat
    this.showMap = false
    this.wheelTurn = 0
  }

  toggleCockpit() {
    this.cockpit = !this.cockpit
    this.cameraBack = CAMERA_BACK
  }

  setGame(game) {
    this.game = game
    if (!this.scene || this.scene.city !== game.city) {
      this.scene = new CityScene(game.city)
      this.scene.addStreetFurniture(game.pedestrians)
    }
    this.cameraBack = CAMERA_BACK
  }

  toggleMap() {
    this.showMap = !this.showMap
  }

  render() {
    if (!this.game) return
    if (this.showMap) {
      drawMap(this.g, this.game, this.game.traffic.time)
    } else if (this.cockpit) {
      // Ease the wheel towards where the car is steering
      this.wheelTurn += (this.game.lotus.steer - this.wheelTurn) * 0.3
      this.#drawStreet(this.#cockpitCamera(), COCKPIT_VIEW_BOTTOM, COCKPIT_HORIZON, false)
      drawCockpit(this.g, this.game, this.wheelTurn)
    } else {
      this.#drawStreet(this.#chaseCamera(), VIEW_H, HORIZON, true)
      this.#drawDashboard()
    }
    if (this.game.over && !this.showMap) this.#drawGameOver()
    this.#present()
  }

  // --- the street ---------------------------------------------------------

  #cockpitCamera() {
    const { lotus } = this.game
    const cos = Math.cos(lotus.angle)
    const sin = Math.sin(lotus.angle)
    return makeCamera({
      x: lotus.x + cos * DRIVER_FORWARD - sin * DRIVER_RIGHT,
      y: lotus.y + sin * DRIVER_FORWARD + cos * DRIVER_RIGHT,
      angle: lotus.angle,
      height: DRIVER_EYE,
      focal: FOCAL,
      centreX: SCREEN_W / 2,
      horizonY: COCKPIT_HORIZON
    })
  }

  #chaseCamera() {
    const { lotus, roadMap } = this.game
    const cos = Math.cos(lotus.angle)
    const sin = Math.sin(lotus.angle)

    // Pull the camera in if it would end up inside a building (mid-swing at a corner)
    let target = CAMERA_BACK
    while (target > CAMERA_MIN_BACK && !roadMap.isOnRoad(lotus.x - cos * target, lotus.y - sin * target)) target -= 1
    this.cameraBack += (target - this.cameraBack) * (target < this.cameraBack ? 0.5 : 0.08)

    return makeCamera({
      x: lotus.x - cos * this.cameraBack,
      y: lotus.y - sin * this.cameraBack,
      angle: lotus.angle,
      height: CAMERA_HEIGHT,
      focal: FOCAL,
      centreX: SCREEN_W / 2,
      horizonY: HORIZON
    })
  }

  #drawStreet(cam, viewHeight, horizon, showLotus) {
    const { g, scene } = this
    const { lotus, traffic } = this.game

    g.save()
    g.beginPath()
    g.rect(0, 0, SCREEN_W, viewHeight)
    g.clip()

    g.fillStyle = PAL.sky
    g.fillRect(0, 0, SCREEN_W, horizon)
    g.fillStyle = PAL.ground
    g.fillRect(0, horizon, SCREEN_W, viewHeight - horizon)

    const inRange = (x, y, range, slack) => {
      const depth = depthOf(cam, x, y)
      return depth > -slack && Math.hypot(x - cam.x, y - cam.y) < range + slack
    }

    // Ground level: road surface, then markings
    for (const quad of scene.roads) {
      if (inRange(quad.cx, quad.cy, DRAW_DISTANCE, 70)) drawPolygon(g, cam, quad.points, PAL.road)
    }
    g.beginPath()
    for (const quad of scene.markings) {
      if (inRange(quad.cx, quad.cy, MARKING_DISTANCE, 5)) tracePolygon(g, cam, quad.points)
    }
    g.fillStyle = PAL.roadMarkings
    g.fill()
    g.beginPath()
    for (const quad of scene.zebraStripes) {
      if (inRange(quad.cx, quad.cy, MARKING_DISTANCE + 60, 10)) tracePolygon(g, cam, quad.points)
    }
    g.fillStyle = PAL.zebraStripe
    g.fill()

    // Everything standing up, drawn far to near
    const items = []

    const buildings = []
    for (const box of scene.buildings) {
      const distance = boxDistance(cam, box)
      if (distance < DRAW_DISTANCE && boxInFront(cam, box)) {
        buildings.push({ box, distance })
        items.push({ distance, draw: () => this.#drawBuilding(cam, box, distance) })
      }
    }

    // Small things beside buildings (pedestrians, posts, garages) get their place in the
    // drawing order from a line of sight, not just distance; see sortKeyFor below
    const keyFor = (x, y, distance) => sortKeyFor(cam, x, y, distance, buildings)

    for (const box of scene.garages) {
      const distance = boxDistance(cam, box)
      if (distance < DRAW_DISTANCE && boxInFront(cam, box)) {
        const cx = (box.minX + box.maxX) / 2
        const cy = (box.minY + box.maxY) / 2
        items.push({
          distance: keyFor(cx, cy, distance),
          draw: () => drawBox(g, cam, box, 0, box.height, PAL.garage, PAL.edge)
        })
      }
    }
    for (const post of scene.lightPosts) {
      const distance = Math.hypot(post.x - cam.x, post.y - cam.y)
      if (distance < DRAW_DISTANCE && depthOf(cam, post.x, post.y) > 1) {
        items.push({ distance: keyFor(post.x, post.y, distance), draw: () => this.#drawLightPost(cam, post, traffic.time) })
      }
    }
    for (const post of scene.posts) {
      const distance = Math.hypot(post.x - cam.x, post.y - cam.y)
      if (distance < DRAW_DISTANCE * 0.75 && depthOf(cam, post.x, post.y) > 1) {
        items.push({ distance: keyFor(post.x, post.y, distance), draw: () => this.#drawPost(cam, post) })
      }
    }
    const { pedestrians } = this.game
    for (const person of pedestrians.people) {
      const pose = pedestrians.pose(person)
      const distance = Math.hypot(pose.x - cam.x, pose.y - cam.y)
      if (distance < DRAW_DISTANCE * 0.6 && depthOf(cam, pose.x, pose.y) > 1) {
        items.push({ distance: keyFor(pose.x, pose.y, distance), draw: () => this.#drawPedestrian(cam, pose, person) })
      }
    }
    for (const car of traffic.cars) {
      const pose = traffic.pose(car)
      const distance = Math.hypot(pose.x - cam.x, pose.y - cam.y)
      if (distance < DRAW_DISTANCE && depthOf(cam, pose.x, pose.y) > -CAR_LENGTH) {
        const model = car.model ?? trafficModelFor(car.id)
        const style = car.wreck ? PAL.wreck : car.role === 'civilian' ? PAL.traffic : PAL[car.role]
        items.push({ distance, draw: () => drawVehicle(g, cam, pose, model, TRAFFIC_SIZE, style) })
      }
    }
    if (showLotus) {
      items.push({
        distance: Math.hypot(lotus.x - cam.x, lotus.y - cam.y),
        draw: () => drawVehicle(g, cam, lotus, 'wedge', LOTUS_SIZE, PAL.lotus, { reversing: lotus.reversing })
      })
    }

    items.sort((a, b) => b.distance - a.distance)
    for (const item of items) item.draw()

    // Bullets: short bright tracers
    g.strokeStyle = PAL.bullet
    g.lineWidth = 1
    for (const bullet of this.game.bullets) {
      if (bullet.px === undefined) continue
      const head = projectPoint(cam, bullet.x, bullet.y, 2.2)
      const tail = projectPoint(cam, bullet.px, bullet.py, 2.2)
      if (!head || !tail) continue
      g.beginPath()
      g.moveTo(Math.round(tail.x) + 0.5, Math.round(tail.y) + 0.5)
      g.lineTo(Math.round(head.x) + 0.5, Math.round(head.y) + 0.5)
      g.stroke()
    }

    g.restore()
  }

  #drawBuilding(cam, box, distance) {
    const { g } = this
    for (const [ax, ay, bx, by] of visibleFaces(cam, box)) {
      // A face pointing back along the camera's view is one we're looking straight at
      const faceAlongX = ax === bx
      const facing = Math.abs(faceAlongX ? cam.cos : cam.sin) > 0.7
      drawPolygon(
        g,
        cam,
        [
          [ax, ay, 0],
          [bx, by, 0],
          [bx, by, box.height],
          [ax, ay, box.height]
        ],
        facing ? shade(box.colour, PAL.facingShade) : box.colour,
        PAL.edge
      )
      if (box.windows && distance < WINDOW_DISTANCE) this.#drawWindows(cam, ax, ay, bx, by, box.height)
    }
  }

  // Rows of dark windows on a building face, filled as one path
  #drawWindows(cam, ax, ay, bx, by, height) {
    const { g } = this
    const length = Math.hypot(bx - ax, by - ay)
    const ux = (bx - ax) / length
    const uy = (by - ay) / length
    const margin = 5
    const spacing = 9
    const winWidth = 4

    g.beginPath()
    for (let z = 6; z + 4 < height - 3; z += 8) {
      for (let d = margin; d + winWidth <= length - margin; d += spacing) {
        const x0 = ax + ux * d
        const y0 = ay + uy * d
        const x1 = x0 + ux * winWidth
        const y1 = y0 + uy * winWidth
        tracePolygon(g, cam, [
          [x0, y0, z],
          [x1, y1, z],
          [x1, y1, z + 4],
          [x0, y0, z + 4]
        ])
      }
    }
    g.fillStyle = PAL.windows
    g.fill()
  }

  #drawPost(cam, post) {
    for (const part of post.parts) {
      const box = { minX: post.x - part.half, maxX: post.x + part.half, minY: post.y - part.half, maxY: post.y + part.half }
      drawBox(this.g, cam, box, part.z0, part.z1, part.colour, null)
    }
  }

  // Pedestrians are flat figures that always face the camera, with legs that step as they walk
  #drawPedestrian(cam, pose, person) {
    const { g } = this
    const feet = projectPoint(cam, pose.x, pose.y, 0)
    if (!feet) return
    const scale = cam.focal / feet.depth // screen pixels per world unit
    const px = (units) => Math.max(1, Math.round(units * scale))
    const yAt = (z) => Math.round(feet.y - z * scale)
    const x = Math.round(feet.x)

    const walking = person.state !== 'waiting'
    const stride = walking ? Math.sin(person.phase * 2.2) * 0.35 : 0

    // Legs
    g.fillStyle = person.legs
    const legW = px(0.45)
    for (const [side, lift] of [
      [-1, Math.max(0, stride)],
      [1, Math.max(0, -stride)]
    ]) {
      const left = side < 0 ? x - legW : x
      g.fillRect(left, yAt(2.0), legW, Math.max(1, yAt(lift) - yAt(2.0)))
    }
    // Body and head
    g.fillStyle = person.clothes
    g.fillRect(x - px(0.65), yAt(3.5), px(1.3), Math.max(1, yAt(2.0) - yAt(3.5)))
    g.fillStyle = person.skin
    g.fillRect(x - px(0.33), yAt(4.3), px(0.66), Math.max(1, yAt(3.6) - yAt(4.3)))
  }

  #drawLightPost(cam, post, time) {
    const { g } = this
    const state = lightState(post.light, time)
    const signal = post.axis === 'ns' ? state.ns : state.ew
    const pole = { minX: post.x - 0.5, maxX: post.x + 0.5, minY: post.y - 0.5, maxY: post.y + 0.5 }
    const head = { minX: post.x - 1.3, maxX: post.x + 1.3, minY: post.y - 1.3, maxY: post.y + 1.3 }
    drawBox(g, cam, pole, 0, 11, PAL.lightPole, null)
    drawBox(g, cam, head, 11, 15, PAL.signals[signal], PAL.edge)
  }

  // --- the dashboard ------------------------------------------------------

  #drawDashboard() {
    const { g } = this
    const { lotus, roadMap, message, city, traffic } = this.game
    const D = PAL.dashboard
    const top = VIEW_H

    g.fillStyle = D.background
    g.fillRect(0, top, SCREEN_W, SCREEN_H - top)
    g.fillStyle = D.frame
    g.fillRect(0, top, SCREEN_W, 2)

    const panel = (x, w) => {
      g.strokeStyle = D.frame
      g.lineWidth = 1
      g.strokeRect(x + 0.5, top + 4.5, w - 1, 39)
    }

    // Speed
    panel(4, 80)
    drawPixelText(g, 'SPEED', 9, top + 7, D.label)
    drawPixelText(g, String(lotus.mph).padStart(3, ' '), 62, top + 15, D.speed, { size: 16, align: 'right' })
    drawPixelText(g, lotus.reversing ? 'REV' : 'MPH', 64, top + 22, D.label)
    const maxMph = 150
    const fraction = Math.min(1, lotus.mph / maxMph)
    g.fillStyle = D.frame
    g.fillRect(9, top + 36, 70, 4)
    g.fillStyle = lotus.mph > 100 ? D.barHigh : D.bar
    g.fillRect(9, top + 36, Math.round(70 * fraction), 4)

    // Heading, score, penalty and cars left
    panel(88, 80)
    const rows = [top + 7, top + 16, top + 25, top + 34]
    drawPixelText(g, 'HEADING', 93, rows[0], D.label)
    drawPixelText(g, lotus.swing ? '-' : lotus.heading, 162, rows[0], D.value, { align: 'right' })
    drawPixelText(g, 'SCORE', 93, rows[1], D.label)
    drawPixelText(g, String(this.game.score), 162, rows[1], D.value, { align: 'right' })
    drawPixelText(g, 'PENALTY', 93, rows[2], D.label)
    drawPixelText(g, String(this.game.penalty), 162, rows[2], D.value, { align: 'right' })
    drawPixelText(g, 'CARS', 93, rows[3], D.label)
    drawPixelText(g, String(this.game.carsLeft), 162, rows[3], D.value, { align: 'right' })

    // Location, fuel and temperature
    panel(172, 80)
    drawPixelText(g, 'LOCATION', 177, rows[0], D.label)
    const where = roadMap.describe(lotus.x, lotus.y).replace('JUNCTION ', '')
    drawPixelText(g, where, 177, rows[1], D.value)
    const flash = Math.floor(traffic.time * 4) % 2 === 0
    const gauge = (label, y, fraction, colour) => {
      drawPixelText(g, label, 177, y, D.label)
      g.fillStyle = D.frame
      g.fillRect(203, y + 1, 44, 5)
      g.fillStyle = colour
      g.fillRect(203, y + 1, Math.round(44 * Math.max(0, Math.min(1, fraction))), 5)
    }
    const fuelColour = lotus.fuel > 0.3 ? D.bar : lotus.fuel > 0.15 ? D.speed : flash ? D.barHigh : D.frame
    gauge('FUEL', rows[2], lotus.fuel, fuelColour)
    const hot = lotus.temperature >= 0.8
    const tempColour = lotus.engine !== 'ok' && hot ? (flash ? D.barHigh : D.speed) : hot ? D.barHigh : lotus.temperature > 0.6 ? D.speed : D.bar
    gauge('TEMP', rows[3], lotus.temperature, tempColour)

    // Message strip
    const active = message && message.until > traffic.time
    const text = active ? message.text : `CITY ${city.index + 1}  ${city.name.toUpperCase()}`
    const colour = active ? (message.alert ? D.alert : D.message) : D.message
    drawPixelText(g, text, SCREEN_W / 2, top + 47, colour, { align: 'center' })
  }

  // All four cars gone
  #drawGameOver() {
    const { g } = this
    const { score, penalty } = this.game
    const D = PAL.dashboard
    g.fillStyle = '#000000'
    g.fillRect(48, 30, 160, 70)
    g.strokeStyle = D.alert
    g.strokeRect(48.5, 30.5, 159, 69)
    drawPixelText(g, 'GAME OVER', 128, 38, D.alert, { size: 16, align: 'center' })
    drawPixelText(g, `SCORE    ${String(score).padStart(6, '0')}`, 128, 62, D.value, { align: 'center' })
    drawPixelText(g, `PENALTY  ${String(penalty).padStart(6, '0')}`, 128, 72, D.value, { align: 'center' })
    drawPixelText(g, 'PRESS ENTER', 128, 87, D.message, { align: 'center' })
  }

  // --- onto the real screen -----------------------------------------------

  #present() {
    const { ctx, canvas } = this
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = PAL.border
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Fill the window, leaving a thin Spectrum-style border
    const border = Math.round(Math.min(canvas.width, canvas.height) * 0.025)
    const scale = Math.min((canvas.width - border * 2) / SCREEN_W, (canvas.height - border * 2) / SCREEN_H)
    const w = Math.round(SCREEN_W * scale)
    const h = Math.round(SCREEN_H * scale)
    const x = Math.floor((canvas.width - w) / 2)
    const y = Math.floor((canvas.height - h) / 2)

    // "Sharp" scaling: blow the pixels up by the largest whole number with no smoothing,
    // then do only the small remaining step smoothly. Every pixel stays the same size
    // and hard-edged, with none of the uneven columns a fractional nearest-neighbour gives.
    const whole = Math.max(1, Math.floor(scale))
    if (whole === scale) {
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(this.screen, x, y, w, h)
      return
    }
    if (!this.upscaled || this.upscaled.width !== SCREEN_W * whole) {
      this.upscaled = document.createElement('canvas')
      this.upscaled.width = SCREEN_W * whole
      this.upscaled.height = SCREEN_H * whole
    }
    const up = this.upscaled.getContext('2d')
    up.imageSmoothingEnabled = false
    up.drawImage(this.screen, 0, 0, this.upscaled.width, this.upscaled.height)

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(this.upscaled, x, y, w, h)
  }
}

// --- helpers ----------------------------------------------------------------

// Draw-order key for a small object standing at (x, y). Items are drawn from the largest
// key down. A building's key is the distance to its nearest point, which for a long wall
// beside the road can be much less than the distance to a pedestrian walking in front of
// it, so distance alone would paint the wall over them. Instead, look along the line of
// sight: buildings the line passes through before reaching the object hide it (draw the
// object first), and buildings it reaches only beyond the object are behind it (draw
// those first).
function sortKeyFor(cam, x, y, distance, buildings) {
  const dx = x - cam.x
  const dy = y - cam.y
  let nearestOccluder = -Infinity
  let nearestBehind = Infinity

  for (const { box, distance: key } of buildings) {
    const t = rayEntry(cam.x, cam.y, dx, dy, box)
    if (t === Infinity) continue
    if (t < 1) nearestOccluder = Math.max(nearestOccluder, key)
    else nearestBehind = Math.min(nearestBehind, key)
  }

  if (nearestOccluder > -Infinity) return nearestOccluder + 0.001
  return Math.min(distance, nearestBehind - 0.001)
}

// Where a ray from (ox, oy) along (dx, dy) first enters a box, as a multiple of (dx, dy);
// Infinity if it misses. 1 is the object itself.
function rayEntry(ox, oy, dx, dy, box) {
  let tMin = 0
  let tMax = Infinity
  for (const [o, d, min, max] of [
    [ox, dx, box.minX, box.maxX],
    [oy, dy, box.minY, box.maxY]
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (o < min || o > max) return Infinity
      continue
    }
    const t1 = (min - o) / d
    const t2 = (max - o) / d
    tMin = Math.max(tMin, Math.min(t1, t2))
    tMax = Math.min(tMax, Math.max(t1, t2))
    if (tMax < tMin) return Infinity
  }
  return tMin
}

function boxDistance(cam, box) {
  const dx = Math.max(box.minX - cam.x, 0, cam.x - box.maxX)
  const dy = Math.max(box.minY - cam.y, 0, cam.y - box.maxY)
  return Math.hypot(dx, dy)
}

function boxInFront(cam, box) {
  return (
    depthOf(cam, box.minX, box.minY) > 1 ||
    depthOf(cam, box.maxX, box.minY) > 1 ||
    depthOf(cam, box.minX, box.maxY) > 1 ||
    depthOf(cam, box.maxX, box.maxY) > 1
  )
}

// The faces of an axis-aligned box that face the camera, as [ax, ay, bx, by] ground edges
function visibleFaces(cam, box) {
  const faces = []
  if (cam.x < box.minX) faces.push([box.minX, box.maxY, box.minX, box.minY])
  if (cam.x > box.maxX) faces.push([box.maxX, box.minY, box.maxX, box.maxY])
  if (cam.y < box.minY) faces.push([box.minX, box.minY, box.maxX, box.minY])
  if (cam.y > box.maxY) faces.push([box.maxX, box.maxY, box.minX, box.maxY])
  return faces
}

function drawBox(g, cam, box, z0, z1, fill, stroke) {
  for (const [ax, ay, bx, by] of visibleFaces(cam, box)) {
    drawPolygon(
      g,
      cam,
      [
        [ax, ay, z0],
        [bx, by, z0],
        [bx, by, z1],
        [ax, ay, z1]
      ],
      fill,
      stroke
    )
  }
  if (cam.height > z1) {
    drawPolygon(
      g,
      cam,
      [
        [box.minX, box.minY, z1],
        [box.maxX, box.minY, z1],
        [box.maxX, box.maxY, z1],
        [box.minX, box.maxY, z1]
      ],
      fill,
      stroke
    )
  }
}

const shadeCache = new Map()

// Darken a #rrggbb colour by a factor
function shade(hex, factor) {
  const key = hex + factor
  let result = shadeCache.get(key)
  if (!result) {
    const value = parseInt(hex.slice(1), 16)
    const channel = (shift) => Math.round(((value >> shift) & 255) * factor)
    result = `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
    shadeCache.set(key, result)
  }
  return result
}


