import './style.css'
import { generateCity } from './city/generator.js'
import { CITY_COUNT } from './city/cityConfig.js'
import { loadOrCreateSeeds, createNewSeeds } from './city/seedStore.js'
import { Game } from './game.js'
import { Controls } from './input/controls.js'
import { CityDebugView } from './debug/cityDebugView.js'
import { ChaseView } from './view/chaseView.js'
import { revFraction } from './view/cockpit.js'
import { Intro } from './screens/intro.js'
import { Title } from './screens/title.js'
import { Sound } from './audio/sound.js'

// The flow: the Spectrum start-up and tape load (Intro), the title screen (choose a city,
// or four new ones), then the game. Escape goes back to the title; so does Enter after
// GAME OVER.

const STEP = 1 / 60 // the simulation always runs in fixed 1/60 s steps
const TRAFFIC_DENSITY = 0.22 // cars per road segment

const canvas = document.querySelector('#screen')
const resetButton = document.querySelector('#reset-car')
const debugView = new CityDebugView(canvas)
const chaseView = new ChaseView(canvas)
const controls = new Controls()
const sound = new Sound()
const intro = new Intro(canvas, sound)
const title = new Title(canvas)

const state = {
  screen: 'intro', // 'intro' | 'title' | 'playing'
  seeds: loadOrCreateSeeds(),
  cityNames: [],
  cityIndex: 0,
  city: null,
  game: null,
  confirmingNew: false,
  paused: false,
  debug: false, // V: the top-down debug view
  lastScore: null
}

function nameCities() {
  state.cityNames = state.seeds.map((seed, i) => generateCity(seed, i).name.toUpperCase())
}

function startCity(index) {
  state.cityIndex = index
  const started = performance.now()
  state.city = generateCity(state.seeds[index], index)
  debugView.setCity(state.city, performance.now() - started)

  const roads = state.city.grid.edges.filter((edge) => edge.present).length
  state.game = new Game(state.city, Math.round(roads * TRAFFIC_DENSITY))
  debugView.setGame(state.game)
  chaseView.setGame(state.game)
  chaseView.showMap = false
  state.paused = false
  state.debug = false
  state.screen = 'playing'
}

function toTitle() {
  if (state.game) state.lastScore = state.game.score
  sound.stopEngine()
  state.screen = 'title'
  state.confirmingNew = false
}

function resetCar() {
  if (state.screen === 'playing' && state.game) state.game.resetCar()
}

resetButton.addEventListener('click', () => {
  resetCar()
  resetButton.blur() // so Space doesn't press it again
})

window.addEventListener('keydown', (event) => {
  sound.unlock() // browsers only allow sound after a key press
  const key = event.key.toLowerCase()

  if (state.screen === 'intro') {
    intro.onKey(event)
    if (event.key === ' ') event.preventDefault()
    return
  }

  if (key === 's') {
    sound.toggle()
    return
  }

  if (state.screen === 'title') {
    if (state.confirmingNew) {
      if (key === 'y') {
        state.seeds = createNewSeeds()
        nameCities()
        state.confirmingNew = false
      } else if (key === 'n' || key === 'escape') {
        state.confirmingNew = false
      }
    } else if (key >= '1' && key <= String(CITY_COUNT)) {
      startCity(Number(key) - 1)
    } else if (key === 'n') {
      state.confirmingNew = true
    } else if (key === 'i') {
      chaseView.toggleCockpit()
    }
    return
  }

  // Playing. Driving keys (Q A O P Space K and the cursor keys) are read by Controls.
  if (key === 'escape') toTitle()
  else if (key === 'enter' && state.game.over) toTitle()
  else if (key === 'r') resetCar()
  else if (key === 'm') chaseView.toggleMap() // the game carries on while you look
  else if (key === 'i') chaseView.toggleCockpit()
  else if (key === 'h') state.paused = !state.paused // H for Hold, as on so many Spectrum games
  else if (key === 'v') state.debug = !state.debug
  else if (state.debug && key === 'c') debugView.toggleFollow()
  else if (state.debug && key === 'l') debugView.toggleLabels()
})

let lastTime = null
let accumulator = 0

function frame(now) {
  const elapsed = lastTime === null ? 0 : Math.min(0.1, (now - lastTime) / 1000)
  lastTime = now
  resetButton.hidden = state.screen !== 'playing' || state.game?.over

  if (state.screen === 'intro') {
    intro.update(elapsed)
    if (intro.done) {
      nameCities()
      state.screen = 'title'
    } else intro.render()
  }

  if (state.screen === 'title') {
    controls.read() // swallow any driving keys pressed on the title screen
    title.render({
      cityNames: state.cityNames,
      cockpit: chaseView.cockpit,
      soundOn: sound.enabled,
      confirmingNew: state.confirmingNew,
      time: now / 1000,
      lastScore: state.lastScore
    })
  }

  if (state.screen === 'playing') {
    const { game } = state
    if (!state.paused) {
      accumulator += elapsed
      while (accumulator >= STEP) {
        game.update(STEP, controls.read())
        accumulator -= STEP
      }
    }

    // Sound: the engine note follows the revs; effects come from the game
    const { lotus } = game
    if (state.paused || game.over) sound.stopEngine()
    else sound.setEngine({ revs: revFraction(Math.abs(lotus.speed)), running: lotus.running, misfire: lotus.power === 0 })
    for (const effect of game.sounds.splice(0)) sound.play(effect)

    if (state.debug) debugView.render(game.traffic.time, { confirmingNew: false, paused: state.paused, fast: false })
    else chaseView.render()
  }

  requestAnimationFrame(frame)
}

requestAnimationFrame(frame)

// Handy in the browser console when debugging: spiritus.game.lotus, spiritus.game.mission...
window.spiritus = state
