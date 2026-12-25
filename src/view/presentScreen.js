// Puts a 256x192 screen onto the real canvas: filling the window with a thin border,
// pixels kept sharp at any size. The border can be a colour, or a function that paints
// it (the striped loading border), given the screen's rectangle in canvas pixels.

const SCREEN_W = 256
const SCREEN_H = 192

let upscaled = null

export function presentScreen(ctx, canvas, screen, border = '#000000') {
  ctx.setTransform(1, 0, 0, 1, 0, 0)

  const margin = Math.round(Math.min(canvas.width, canvas.height) * 0.025)
  const scale = Math.min((canvas.width - margin * 2) / SCREEN_W, (canvas.height - margin * 2) / SCREEN_H)
  const w = Math.round(SCREEN_W * scale)
  const h = Math.round(SCREEN_H * scale)
  const x = Math.floor((canvas.width - w) / 2)
  const y = Math.floor((canvas.height - h) / 2)

  if (typeof border === 'function') border(ctx, { x, y, w, h, scale }, canvas)
  else {
    ctx.fillStyle = border
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  // "Sharp" scaling: blow the pixels up by the largest whole number with no smoothing,
  // then do only the small remaining step smoothly. Every pixel stays the same size
  // and hard-edged, with none of the uneven columns a fractional nearest-neighbour gives.
  const whole = Math.max(1, Math.floor(scale))
  if (whole === scale) {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(screen, x, y, w, h)
    return
  }
  if (!upscaled || upscaled.width !== SCREEN_W * whole) {
    upscaled = document.createElement('canvas')
    upscaled.width = SCREEN_W * whole
    upscaled.height = SCREEN_H * whole
  }
  const up = upscaled.getContext('2d')
  up.imageSmoothingEnabled = false
  up.drawImage(screen, 0, 0, upscaled.width, upscaled.height)

  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(upscaled, x, y, w, h)
}
