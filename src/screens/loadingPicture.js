// The loading screen picture: original art drawn in code (a night city, the road and a
// wedge sports car from behind, under the title), then squeezed into the Spectrum's
// colour rules: every 8x8 block may hold only two colours, which gives the famous
// "colour clash". It returns the finished colour picture, plus the black-on-white
// bitmap that appears first while loading, before the colours arrive.

import { SPECTRUM } from '../core/palette.js'
import { createRng } from '../core/rng.js'
import { drawPixelText } from '../view/pixelText.js'

const W = 256
const H = 192

export function makeLoadingPicture() {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  const rng = createRng(1986)

  // Night sky with stars and a moon
  g.fillStyle = SPECTRUM.blue
  g.fillRect(0, 0, W, 112)
  g.fillStyle = SPECTRUM.brightWhite
  for (let i = 0; i < 70; i++) g.fillRect(rng.int(0, W - 1), rng.int(0, 100), 1, 1)
  g.beginPath()
  g.arc(222, 72, 9, 0, Math.PI * 2)
  g.fill()

  // The city skyline: dark blocks with lit windows
  let x = 0
  while (x < W) {
    const width = rng.int(14, 30)
    const height = rng.int(18, 46)
    const top = 112 - height
    g.fillStyle = SPECTRUM.black
    g.fillRect(x, top, width, height)
    g.fillStyle = SPECTRUM.brightYellow
    for (let wy = top + 3; wy < 108; wy += 5) {
      for (let wx = x + 2; wx < x + width - 2; wx += 4) {
        if (rng.chance(0.45)) g.fillRect(wx, wy, 2, 2)
      }
    }
    x += width + rng.int(0, 2)
  }

  // The road, vanishing towards the middle of the skyline
  g.fillStyle = SPECTRUM.black
  g.fillRect(0, 112, W, H - 112)
  g.strokeStyle = SPECTRUM.white
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(128 - 6, 112)
  g.lineTo(8, H)
  g.moveTo(128 + 6, 112)
  g.lineTo(W - 8, H)
  g.stroke()
  g.fillStyle = SPECTRUM.white
  for (let i = 0; i < 6; i++) {
    const t0 = i / 6
    const t1 = t0 + 0.07
    const y0 = 112 + t0 * t0 * (H - 112)
    const y1 = 112 + t1 * t1 * (H - 112)
    g.fillRect(127, y0, 2, Math.max(1, y1 - y0))
  }

  // The car from behind: a low white wedge
  const cx = 128
  const base = 182
  g.fillStyle = SPECTRUM.black
  g.fillRect(cx - 44, base - 6, 14, 10) // tyres
  g.fillRect(cx + 30, base - 6, 14, 10)
  g.fillStyle = SPECTRUM.brightWhite
  g.beginPath()
  g.moveTo(cx - 46, base)
  g.lineTo(cx + 46, base)
  g.lineTo(cx + 44, base - 18)
  g.lineTo(cx + 26, base - 30)
  g.lineTo(cx - 26, base - 30)
  g.lineTo(cx - 44, base - 18)
  g.closePath()
  g.fill()
  g.fillStyle = SPECTRUM.black
  g.beginPath() // rear screen
  g.moveTo(cx - 22, base - 20)
  g.lineTo(cx + 22, base - 20)
  g.lineTo(cx + 18, base - 28)
  g.lineTo(cx - 18, base - 28)
  g.closePath()
  g.fill()
  g.fillStyle = SPECTRUM.brightRed
  g.fillRect(cx - 42, base - 15, 14, 5) // tail lights
  g.fillRect(cx + 28, base - 15, 14, 5)
  g.fillStyle = SPECTRUM.brightYellow
  g.fillRect(cx - 12, base - 10, 24, 6) // rear plate

  // The title, with a red drop shadow
  for (const [text, y] of [
    ['SPIRITUS', 10],
    ['TURBINIS', 36]
  ]) {
    drawPixelText(g, text, W / 2 + 2, y + 2, SPECTRUM.red, { size: 24, align: 'center' })
    drawPixelText(g, text, W / 2, y, SPECTRUM.brightYellow, { size: 24, align: 'center' })
  }

  return applyColourClash(canvas)
}

// Two colours per 8x8 block, as on the real thing
function applyColourClash(source) {
  const g = source.getContext('2d')
  const image = g.getImageData(0, 0, W, H)
  const data = image.data

  const bitmap = document.createElement('canvas')
  bitmap.width = W
  bitmap.height = H
  const bg = bitmap.getContext('2d')
  const bitmapImage = bg.createImageData(W, H)
  const bits = bitmapImage.data

  for (let cy = 0; cy < H; cy += 8) {
    for (let cx = 0; cx < W; cx += 8) {
      // The two commonest colours in this block become its ink and paper
      const counts = new Map()
      for (let y = cy; y < cy + 8; y++) {
        for (let x = cx; x < cx + 8; x++) {
          const i = (y * W + x) * 4
          const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
          counts.set(key, (counts.get(key) ?? 0) + 1)
        }
      }
      const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
      const paper = ranked[0][0]
      const ink = ranked[1] ? ranked[1][0] : paper

      for (let y = cy; y < cy + 8; y++) {
        for (let x = cx; x < cx + 8; x++) {
          const i = (y * W + x) * 4
          const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
          const isInk = key !== paper && (key === ink || distance(key, ink) < distance(key, paper))
          const colour = isInk ? ink : paper
          data[i] = (colour >> 16) & 255
          data[i + 1] = (colour >> 8) & 255
          data[i + 2] = colour & 255
          // The plain bitmap: ink is black on white paper
          const v = isInk ? 0 : 215
          bits[i] = v
          bits[i + 1] = v
          bits[i + 2] = v
          bits[i + 3] = 255
        }
      }
    }
  }

  g.putImageData(image, 0, 0)
  bg.putImageData(bitmapImage, 0, 0)
  return { colour: source, bitmap }
}

function distance(a, b) {
  const dr = ((a >> 16) & 255) - ((b >> 16) & 255)
  const dg = ((a >> 8) & 255) - ((b >> 8) & 255)
  const db = (a & 255) - (b & 255)
  return dr * dr + dg * dg + db * db
}
