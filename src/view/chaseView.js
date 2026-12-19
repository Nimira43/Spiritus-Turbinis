// The chase view: the street seen from just behind and above the Lotus, as in the
// original. Everything is drawn at the Spectrum's own resolution (256x192) and then
// scaled up by a whole number, so every pixel stays hard-edged.

import { makeCamera, drawPolygon, tracePolygon, depthOf } from './projector.js'
import { CityScene } from './cityScene.js'
import { CHASE_PALETTE as PAL } from './chasePalette.js'
import { drawPixelText } from './pixelText.js'
import { rectCorners } from '../core/collision.js'
import { lightState } from '../city/trafficLights.js'
import { CAR_LENGTH, CAR_WIDTH } from '../traffic/traffic.js'
import { LOTUS_LENGTH, LOTUS_WIDTH } from '../player/lotus.js'

const SCREEN_W = 256
const SCREEN_H = 192
const VIEW_H = 132 // the street view; the dashboard fills the rest

const CAMERA_BACK = 24
const CAMERA_MIN_BACK = 5
const CAMERA_HEIGHT = 10.5
const FOCAL = 150
const HORIZON = 48

const DRAW_DISTANCE = 460
const WINDOW_DISTANCE = 240
const MARKING_DISTANCE = 220

const TRAFFIC_STYLE = {
  length: CAR_LENGTH,
  width: CAR_WIDTH,
  bodyHeight: 3.5,
  cabinHeight: 2.3,
  body: PAL.trafficBody,
  outline: PAL.trafficOutline,
  glass: PAL.glass
}

const LOTUS_STYLE = {
  length: LOTUS_LENGTH,
  width: LOTUS_WIDTH,
  bodyHeight: 2.8,
  cabinHeight: 1.9,
  body: PAL.lotusBody,
  outline: PAL.lotusOutline,
  glass: PAL.lotusGlass
}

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
  }

  setGame(game) {
    this.game = game
    if (!this.scene || this.scene.city !== game.city) this.scene = new CityScene(game.city)
    this.cameraBack = CAMERA_BACK
  }

  render() {
    if (!this.game) return
    this.#drawStreet()
    this.#drawDashboard()
    this.#present()
  }

  // --- the street ---------------------------------------------------------

  #camera() {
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

  #drawStreet() {
    const { g, scene } = this
    const { lotus, traffic } = this.game
    const cam = this.#camera()

    g.save()
    g.beginPath()
    g.rect(0, 0, SCREEN_W, VIEW_H)
    g.clip()

    g.fillStyle = PAL.sky
    g.fillRect(0, 0, SCREEN_W, HORIZON)
    g.fillStyle = PAL.ground
    g.fillRect(0, HORIZON, SCREEN_W, VIEW_H - HORIZON)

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

    // Everything standing up, drawn far to near
    const items = []

    for (const box of scene.buildings) {
      const distance = boxDistance(cam, box)
      if (distance < DRAW_DISTANCE && boxInFront(cam, box)) {
        items.push({ distance, draw: () => this.#drawBuilding(cam, box, distance) })
      }
    }
    for (const box of scene.garages) {
      const distance = boxDistance(cam, box)
      if (distance < DRAW_DISTANCE && boxInFront(cam, box)) {
        items.push({ distance, draw: () => drawBox(g, cam, box, 0, box.height, PAL.garage, PAL.edge) })
      }
    }
    for (const post of scene.lightPosts) {
      const distance = Math.hypot(post.x - cam.x, post.y - cam.y)
      if (distance < DRAW_DISTANCE && depthOf(cam, post.x, post.y) > 1) {
        items.push({ distance, draw: () => this.#drawLightPost(cam, post, traffic.time) })
      }
    }
    for (const car of traffic.cars) {
      const pose = traffic.pose(car)
      const distance = Math.hypot(pose.x - cam.x, pose.y - cam.y)
      if (distance < DRAW_DISTANCE && depthOf(cam, pose.x, pose.y) > -CAR_LENGTH) {
        items.push({ distance, draw: () => this.#drawCar(cam, pose, TRAFFIC_STYLE) })
      }
    }
    items.push({
      distance: Math.hypot(lotus.x - cam.x, lotus.y - cam.y),
      draw: () => this.#drawCar(cam, lotus, LOTUS_STYLE, lotus.reversing)
    })

    items.sort((a, b) => b.distance - a.distance)
    for (const item of items) item.draw()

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

  #drawLightPost(cam, post, time) {
    const { g } = this
    const state = lightState(post.light, time)
    const signal = post.axis === 'ns' ? state.ns : state.ew
    const pole = { minX: post.x - 0.5, maxX: post.x + 0.5, minY: post.y - 0.5, maxY: post.y + 0.5 }
    const head = { minX: post.x - 1.3, maxX: post.x + 1.3, minY: post.y - 1.3, maxY: post.y + 1.3 }
    drawBox(g, cam, pole, 0, 11, PAL.lightPole, null)
    drawBox(g, cam, head, 11, 15, PAL.signals[signal], PAL.edge)
  }

  // A car as two boxes: the body, and a cabin set back on top of it
  #drawCar(cam, pose, style, reversing = false) {
    const { g } = this
    const cos = Math.cos(pose.angle)
    const sin = Math.sin(pose.angle)

    const body = rectCorners({ x: pose.x, y: pose.y, angle: pose.angle, length: style.length, width: style.width })
    drawOrientedBox(g, cam, body, 0, style.bodyHeight, style.body, style.outline)

    // Rear lights, visible when we're behind it
    const rearX = pose.x - cos * (style.length / 2 + 0.05)
    const rearY = pose.y - sin * (style.length / 2 + 0.05)
    const facingAway = (cam.x - rearX) * -cos + (cam.y - rearY) * -sin > 0
    if (facingAway) {
      const lights = reversing ? PAL.reversingLights : PAL.rearLights
      for (const side of [-1, 1]) {
        const offset = side * (style.width / 2 - 1.2)
        const cx = rearX - sin * offset
        const cy = rearY + cos * offset
        const half = 0.8
        drawPolygon(
          g,
          cam,
          [
            [cx - sin * half, cy + cos * half, 1.4],
            [cx + sin * half, cy - cos * half, 1.4],
            [cx + sin * half, cy - cos * half, 2.4],
            [cx - sin * half, cy + cos * half, 2.4]
          ],
          lights
        )
      }
    }

    const cabin = rectCorners({
      x: pose.x - cos * style.length * 0.08,
      y: pose.y - sin * style.length * 0.08,
      angle: pose.angle,
      length: style.length * 0.55,
      width: style.width * 0.84
    })
    drawOrientedBox(g, cam, cabin, style.bodyHeight, style.bodyHeight + style.cabinHeight, style.glass, style.outline)
  }

  // --- the dashboard ------------------------------------------------------

  #drawDashboard() {
    const { g } = this
    const { lotus, roadMap, stats, message, city, traffic } = this.game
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

    // Heading and lane
    panel(88, 80)
    drawPixelText(g, 'HEADING', 93, top + 7, D.label)
    drawPixelText(g, lotus.swing ? '-' : lotus.heading, 150, top + 6, D.value, { size: 16, align: 'center' })
    drawPixelText(g, 'LANE', 93, top + 22, D.label)
    drawPixelText(g, lotus.laneSide === 1 ? 'NEAR' : 'OFF', 162, top + 22, D.value, { align: 'right' })
    drawPixelText(g, 'HITS', 93, top + 31, D.label)
    drawPixelText(g, String(stats.kerbHits + stats.carsHit), 162, top + 31, D.value, { align: 'right' })

    // Location and clock
    panel(172, 80)
    drawPixelText(g, 'LOCATION', 177, top + 7, D.label)
    const where = roadMap.describe(lotus.x, lotus.y).replace('JUNCTION ', '')
    drawPixelText(g, where, 177, top + 17, D.value)
    drawPixelText(g, 'TIME', 177, top + 31, D.label)
    drawPixelText(g, formatClock(traffic.time), 247, top + 31, D.value, { align: 'right' })

    // Message strip
    const active = message && message.until > traffic.time
    const text = active ? message.text : `CITY ${city.index + 1}  ${city.name.toUpperCase()}`
    const colour = active ? (message.alert ? D.alert : D.message) : D.message
    drawPixelText(g, text, SCREEN_W / 2, top + 47, colour, { align: 'center' })
  }

  // --- onto the real screen -----------------------------------------------

  #present() {
    const { ctx, canvas } = this
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = PAL.border
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    // Largest whole-number scale that still leaves a Spectrum-style border
    const scale = Math.max(1, Math.floor(Math.min(canvas.width / (SCREEN_W + 48), canvas.height / (SCREEN_H + 40))))
    const w = SCREEN_W * scale
    const h = SCREEN_H * scale
    ctx.drawImage(this.screen, Math.floor((canvas.width - w) / 2), Math.floor((canvas.height - h) / 2), w, h)
  }
}

// --- helpers ----------------------------------------------------------------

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

function drawOrientedBox(g, cam, corners, z0, z1, fill, stroke) {
  const cx = corners.reduce((sum, c) => sum + c.x, 0) / 4
  const cy = corners.reduce((sum, c) => sum + c.y, 0) / 4

  for (let i = 0; i < 4; i++) {
    const a = corners[i]
    const b = corners[(i + 1) % 4]
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2
    if ((cam.x - mx) * (mx - cx) + (cam.y - my) * (my - cy) <= 0) continue
    drawPolygon(
      g,
      cam,
      [
        [a.x, a.y, z0],
        [b.x, b.y, z0],
        [b.x, b.y, z1],
        [a.x, a.y, z1]
      ],
      fill,
      stroke
    )
  }
  if (cam.height > z1) {
    drawPolygon(
      g,
      cam,
      corners.map((c) => [c.x, c.y, z1]),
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

function formatClock(seconds) {
  const minutes = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${minutes}:${String(secs).padStart(2, '0')}`
}

