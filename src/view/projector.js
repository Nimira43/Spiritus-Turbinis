// A simple pinhole camera for the chase view. World: x east, y south (as on the map),
// z up. The camera looks horizontally along `angle`; the horizon is a fixed screen row.

const NEAR = 1.5

export function makeCamera({ x, y, angle, height, focal, centreX, horizonY }) {
  return { x, y, cos: Math.cos(angle), sin: Math.sin(angle), height, focal, centreX, horizonY }
}

// World point → camera space: r = right of the camera, z = depth ahead, h = height above the eye
export function toCamera(cam, wx, wy, wz) {
  const dx = wx - cam.x
  const dy = wy - cam.y
  return {
    r: -dx * cam.sin + dy * cam.cos,
    z: dx * cam.cos + dy * cam.sin,
    h: wz - cam.height
  }
}

export function depthOf(cam, wx, wy) {
  return (wx - cam.x) * cam.cos + (wy - cam.y) * cam.sin
}

// Clip a camera-space polygon against the near plane (Sutherland–Hodgman on z)
function clipNear(points) {
  const result = []
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const aIn = a.z >= NEAR
    const bIn = b.z >= NEAR
    if (aIn) result.push(a)
    if (aIn !== bIn) {
      const t = (NEAR - a.z) / (b.z - a.z)
      result.push({ r: a.r + (b.r - a.r) * t, z: NEAR, h: a.h + (b.h - a.h) * t })
    }
  }
  return result
}

// Project a single world point; null if it's behind the near plane
export function projectPoint(cam, wx, wy, wz) {
  const p = toCamera(cam, wx, wy, wz)
  if (p.z < NEAR) return null
  return { ...project(cam, p), depth: p.z }
}

function project(cam, p) {
  return {
    x: cam.centreX + (cam.focal * p.r) / p.z,
    y: cam.horizonY - (cam.focal * p.h) / p.z
  }
}

// Add a world-space polygon ([[x, y, z], ...]) to the current path without filling it,
// so many small polygons (windows, say) can be filled in one go. False if not visible.
export function tracePolygon(ctx, cam, worldPoints) {
  const clipped = clipNear(worldPoints.map(([x, y, z]) => toCamera(cam, x, y, z)))
  if (clipped.length < 3) return false
  clipped.forEach((p, i) => {
    const s = project(cam, p)
    if (i === 0) ctx.moveTo(s.x, s.y)
    else ctx.lineTo(s.x, s.y)
  })
  ctx.closePath()
  return true
}

// Draw a single world-space polygon. Returns false if nothing was visible.
export function drawPolygon(ctx, cam, worldPoints, fill, stroke = null) {
  ctx.beginPath()
  if (!tracePolygon(ctx, cam, worldPoints)) return false
  if (fill) {
    ctx.fillStyle = fill
    ctx.fill()
  }
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1
    ctx.stroke()
  }
  return true
}
