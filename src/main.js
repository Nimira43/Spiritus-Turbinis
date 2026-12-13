import './style.css'
import { generateCity } from './city/generator.js'
import { CITY_COUNT } from './city/cityConfig.js'
import { loadOrCreateSeeds, createNewSeeds, saveSeeds, randomSeed } from './city/seedStore.js'
import { CityDebugView } from './debug/cityDebugView.js'

// For now the game boots straight into the city generator's debug view.
// The loading sequence, title screen (Continue / New) and driving come next.

const canvas = document.querySelector('#screen')
const view = new CityDebugView(canvas)

const state = {
  seeds: loadOrCreateSeeds(),
  cityIndex: 0,
  confirmingNew: false
}

function showCity(index) {
  state.cityIndex = index
  const started = performance.now()
  const city = generateCity(state.seeds[index], index)
  view.setCity(city, performance.now() - started)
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
  }
})

function frame(now) {
  view.render(now / 1000, state)
  requestAnimationFrame(frame)
}

showCity(0)
requestAnimationFrame(frame)
