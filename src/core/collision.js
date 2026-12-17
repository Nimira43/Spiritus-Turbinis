// Rotated-rectangle helpers. A rect is { x, y, angle, length, width },
// centred on (x, y), with `length` along its heading.

export function rectCorners({ x, y, angle, length, width }) {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const hl = length / 2
  const hw = width / 2
  return [
    [hl, hw],
    [hl, -hw],
    [-hl, -hw],
    [-hl, hw]
  ].map(([f, s]) => ({ x: x + f * cos - s * sin, y: y + f * sin + s * cos }))
}

// Separating-axis test for two rotated rectangles
export function rectsOverlap(a, b) {
  const cornersA = rectCorners(a)
  const cornersB = rectCorners(b)
  const axes = [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]

  for (const angle of axes) {
    const ax = Math.cos(angle)
    const ay = Math.sin(angle)
    const project = (corners) => corners.map((c) => c.x * ax + c.y * ay)
    const pa = project(cornersA)
    const pb = project(cornersB)
    if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false
  }
  return true
}
