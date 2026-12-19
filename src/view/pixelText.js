// Crisp text for the 256x192 screen. Canvas text is always anti-aliased, so each string
// is drawn once off-screen, snapped to hard pixels, and cached.
// (A placeholder until a proper 8x8 Spectrum-style font goes in.)

const cache = new Map()
const MAX_CACHE = 400

function renderText(text, colour, size) {
  const font = `bold ${size}px "Courier New", monospace`
  const measure = document.createElement('canvas').getContext('2d')
  measure.font = font
  const width = Math.max(1, Math.ceil(measure.measureText(text).width) + 2)
  const height = size + 3

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.font = font
  ctx.textBaseline = 'top'
  ctx.fillStyle = colour
  ctx.fillText(text, 1, 1)

  // Snap every pixel to fully on or fully off
  const image = ctx.getImageData(0, 0, width, height)
  const data = image.data
  for (let i = 3; i < data.length; i += 4) data[i] = data[i] > 100 ? 255 : 0
  ctx.putImageData(image, 0, 0)
  return canvas
}

export function drawPixelText(ctx, text, x, y, colour, { size = 8, align = 'left' } = {}) {
  const key = `${size}|${colour}|${text}`
  let image = cache.get(key)
  if (!image) {
    if (cache.size > MAX_CACHE) cache.clear()
    image = renderText(text, colour, size)
    cache.set(key, image)
  }
  let left = x
  if (align === 'right') left = x - image.width
  else if (align === 'center') left = Math.round(x - image.width / 2)
  ctx.drawImage(image, Math.round(left), Math.round(y))
  return image.width
}
