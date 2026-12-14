import './style.css'
import { generateCity } from './city/generator.js'
import { CITY_COUNT } from './city/cityConfig.js'
import { loadOrCreateSeeds, createNewSeeds, saveSeeds, randomSeed } from './city/seedStore.js'
import { Traffic } from './traffic/traffic.js'
import { CityDebugView } from './debug/cityDebugView.js'

// For now the game boots straight into the top-down debug view of the city and its traffic.
// The loading sequence, title screen (Continue / New) and driving come later.

const STEP = 1 / 60 // the simulation always runs in fixed 1/60 s steps
const TRAFFIC_DENSITY = 0.22 // cars per road segment
const TRAFFIC_STEP = 10 // cars added/removed per + / - press

const canvas = document.querySelector('#screen')
const view = new CityDebugView(canvas)

const state = {
  seeds: loadOrCreateSeeds(),
  cityIndex: 0,
  city: null,
  traffic: null,
  confirmingNew: false,
  paused: false,
  fast: false
}

function showCity(index) {
  state.cityIndex = index
  const started = performance.now()
  state.city = generateCity(state.seeds[index], index)
  view.setCity(state.city, performance.now() - started)

  const roads = state.city.grid.edges.filter((edge) => edge.present).length
  state.traffic = new Traffic(state.city, Math.round(roads * TRAFFIC_DENSITY))
  view.setTraffic(state.traffic)
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase()

  if (state.confirmingNew) {
    if (key === 'y') {
      state.seeds = createNewSeeds()
      state.confirmingNew = false
      showCity(state.cityIndex)
    } else if (key === 'n' || key === 'escape') {
      state.confirmingNew = false
    }
    return
  }

  if (key >= '1' && key <= String(CITY_COUNT)) {
    showCity(Number(key) - 1)
  } else if (key === 'r') {
    // Debug convenience: replace just this city's seed
    state.seeds[state.cityIndex] = randomSeed()
    saveSeeds(state.seeds)
    showCity(state.cityIndex)
  } else if (key === 'n') {
    state.confirmingNew = true
  } else if (key === 'l') {
    view.toggleLabels()
  } else if (key === ' ') {
    event.preventDefault()
    state.paused = !state.paused
  } else if (key === 'f') {
    state.fast = !state.fast
  } else if (key === '+' || key === '=') {
    state.traffic.setCount(state.traffic.count + TRAFFIC_STEP)
  } else if (key === '-' || key === '_') {
    state.traffic.setCount(state.traffic.count - TRAFFIC_STEP)
  }
})

let lastTime = null
let accumulator = 0

function frame(now) {
  const elapsed = lastTime === null ? 0 : Math.min(0.1, (now - lastTime) / 1000)
  lastTime = now

  if (!state.paused) {
    accumulator += elapsed * (state.fast ? 4 : 1)
    while (accumulator >= STEP) {
      state.traffic.update(STEP)
      accumulator -= STEP
    }
  }

  // Lights run on the simulation clock, so pausing freezes them too
  view.render(state.traffic.time, state)
  requestAnimationFrame(frame)
}

showCity(0)
requestAnimationFrame(frame)
