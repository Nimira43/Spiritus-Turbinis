import './style.css'
import { generateCity } from './city/generator.js'
import { CITY_COUNT } from './city/cityConfig.js'
import { loadOrCreateSeeds, createNewSeeds, saveSeeds, randomSeed } from './city/seedStore.js'
import { Game } from './game.js'
import { Controls } from './input/controls.js'
import { CityDebugView } from './debug/cityDebugView.js'
import { ChaseView } from './view/chaseView.js'

// The game boots straight into the chase view (V switches to the top-down debug view).
// The loading sequence and title screen (Continue / New) come later.

const STEP = 1 / 60 // the simulation always runs in fixed 1/60 s steps
const TRAFFIC_DENSITY = 0.22 // cars per road segment
const TRAFFIC_STEP = 10 // cars added/removed per + / - press

const canvas = document.querySelector('#screen')
const view = new CityDebugView(canvas)
const chaseView = new ChaseView(canvas)
const controls = new Controls()

const state = {
  seeds: loadOrCreateSeeds(),
  cityIndex: 0,
  city: null,
  game: null,
  confirmingNew: false,
  paused: false,
  fast: false,
  mode: 'chase' // 'chase' | 'debug'
}

function showCity(index) {
  state.cityIndex = index
  const started = performance.now()
  state.city = generateCity(state.seeds[index], index)
  view.setCity(state.city, performance.now() - started)

  const roads = state.city.grid.edges.filter((edge) => edge.present).length
  state.game = new Game(state.city, Math.round(roads * TRAFFIC_DENSITY))
  view.setGame(state.game)
  chaseView.setGame(state.game)
}

// Debug keys. Driving keys (Q A O P Space and the cursor keys) are handled by Controls.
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
    // Replace just this city's seed
    state.seeds[state.cityIndex] = randomSeed()
    saveSeeds(state.seeds)
    showCity(state.cityIndex)
  } else if (key === 'n') {
    state.confirmingNew = true
  } else if (key === 'l') {
    view.toggleLabels()
  } else if (key === 'v') {
    state.mode = state.mode === 'chase' ? 'debug' : 'chase'
  } else if (key === 'm') {
    // The map, as in the original (the game carries on while you look)
    chaseView.toggleMap()
  } else if (key === 'i') {
    // Inside the car (cockpit) or behind it
    chaseView.toggleCockpit()
  } else if (key === 'c') {
    view.toggleFollow()
  } else if (key === 'h') {
    // H for Hold, as on so many Spectrum games
    state.paused = !state.paused
  } else if (key === 'f') {
    state.fast = !state.fast
  } else if (key === 'enter') {
    // Game over: start a new game in this city. Otherwise (debug) put the Lotus back at the start.
    if (state.game.over) showCity(state.cityIndex)
    else state.game.restartLotus()
  } else if (key === '+' || key === '=') {
    state.game.traffic.setCount(state.game.traffic.count + TRAFFIC_STEP)
  } else if (key === '-' || key === '_') {
    state.game.traffic.setCount(state.game.traffic.count - TRAFFIC_STEP)
  }
})

let lastTime = null
let accumulator = 0

function frame(now) {
  const elapsed = lastTime === null ? 0 : Math.min(0.1, (now - lastTime) / 1000)
  lastTime = now

  if (!state.paused && !state.confirmingNew) {
    accumulator += elapsed * (state.fast ? 4 : 1)
    while (accumulator >= STEP) {
      state.game.update(STEP, controls.read())
      accumulator -= STEP
    }
  }

  // Lights run on the simulation clock, so holding freezes them too
  if (state.mode === 'chase' && !state.confirmingNew) chaseView.render()
  else view.render(state.game.traffic.time, state)
  requestAnimationFrame(frame)
}

showCity(0)
requestAnimationFrame(frame)

// Handy in the browser console when debugging: spiritus.game.lotus, spiritus.game.pedestrians...
window.spiritus = state
