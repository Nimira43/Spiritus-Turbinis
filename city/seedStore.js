// Continue/New support: the four cities are stored as four seeds, nothing more.

import { CITY_COUNT } from './cityConfig.js'

const STORAGE_KEY = 'spiritus-turbinis.cities.v1'

export function randomSeed() {
  const values = new Uint32Array(1)
  crypto.getRandomValues(values)
  return values[0]
}

export function hasSavedCities() {
  return loadSeeds() !== null
}

export function loadSeeds() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const { seeds } = JSON.parse(raw)
    const valid =
      Array.isArray(seeds) &&
      seeds.length === CITY_COUNT &&
      seeds.every((seed) => Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
    return valid ? seeds : null
  } catch {
    return null
  }
}

export function saveSeeds(seeds) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ seeds }))
  } catch {
    // Storage unavailable (private browsing etc.): the cities just won't persist
  }
}

export function createNewSeeds() {
  const seeds = Array.from({ length: CITY_COUNT }, randomSeed)
  saveSeeds(seeds)
  return seeds
}

export function loadOrCreateSeeds() {
  return loadSeeds() ?? createNewSeeds()
}

// Short, writable code for a seed, e.g. "1Z4K9QX"
export function seedToCode(seed) {
  return seed.toString(36).toUpperCase().padStart(7, '0')
}

export function codeToSeed(code) {
  const seed = parseInt(String(code).trim(), 36)
  return Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff ? seed : null
}
