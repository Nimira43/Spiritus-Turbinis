// Draws a vehicle model in the chase view. Every face that points towards the camera
// is collected, sorted far to near, shaded by which way it faces, and drawn.

import { drawPolygon } from './projector.js'
import { modelFaces } from './vehicleModels.js'

// Light from above, slightly from the south-west, so cars read as solid
const LIGHT = normalise([-0.35, 0.45, 0.82])
const DETAIL_DISTANCE = 200 // beyond this, skip wheels and lights

export function drawVehicle(g, cam, pose, model, size, style, { reversing = false } = {}) {
  const cos = Math.cos(pose.angle)
  const sin = Math.sin(pose.angle)
  const camZ = cam.height
  const distance = Math.hypot(pose.x - cam.x, pose.y - cam.y)
  const detailed = distance < DETAIL_DISTANCE

  // Local (u forward, s right, z up) → world
  const toWorld = ([u, s, z]) => [pose.x + cos * u - sin * s, pose.y + sin * u + cos * s, z]

  const visible = []
  for (const face of modelFaces(model, size.length, size.width)) {
    if (!detailed && (face.decal || face.role === 'tyre')) continue

    const [nu, ns, nz] = face.normal
    const nx = cos * nu - sin * ns
    const ny = sin * nu + cos * ns

    const points = face.points.map(toWorld)
    let cx = 0
    let cy = 0
    let cz = 0
    for (const [x, y, z] of points) {
      cx += x
      cy += y
      cz += z
    }
    cx /= points.length
    cy /= points.length
    cz /= points.length

    // Back-face cull
    if ((cam.x - cx) * nx + (cam.y - cy) * ny + (camZ - cz) * nz <= 0) continue

    const depth = Math.hypot(cam.x - cx, cam.y - cy, camZ - cz) - (face.decal ? 0.5 : 0)
    visible.push({ face, points, depth, lightness: nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2] })
  }

  visible.sort((a, b) => b.depth - a.depth)

  for (const { face, points, lightness } of visible) {
    const colour = colourFor(face.role, style, reversing)
    const shaded = face.role === 'body' || face.role === 'glass' || face.role === 'tyre'
    const fill = shaded ? shade(colour, 0.78 + 0.32 * Math.max(0, lightness)) : colour
    const stroke = face.decal || face.role === 'tyre' ? null : style.outline
    drawPolygon(g, cam, points, fill, stroke)
  }
}

function colourFor(role, style, reversing) {
  switch (role) {
    case 'glass':
      return style.glass
    case 'tyre':
      return style.tyre
    case 'tail':
      return reversing ? style.reversing : style.tail
    case 'head':
      return style.head
    case 'plateRear':
      return style.plateRear
    case 'plateFront':
      return style.plateFront
    default:
      return style.body
  }
}

const shadeCache = new Map()

// Scale a #rrggbb colour's brightness (factor above 1 lightens, capped at white)
function shade(hex, factor) {
  const quantised = Math.round(factor * 20) / 20
  const key = hex + quantised
  let result = shadeCache.get(key)
  if (!result) {
    const value = parseInt(hex.slice(1), 16)
    // A small lift on lit faces, so even black cars catch the light on roofs and bonnets
    const lift = Math.max(0, quantised - 0.78) * 70
    const channel = (shift) => Math.min(255, Math.round(((value >> shift) & 255) * quantised + lift))
    result = `rgb(${channel(16)}, ${channel(8)}, ${channel(0)})`
    shadeCache.set(key, result)
  }
  return result
}

function normalise([x, y, z]) {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}
