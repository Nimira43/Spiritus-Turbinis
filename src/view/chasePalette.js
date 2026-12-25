// Colours for the chase view, gathered in one place so they're easy to tune.
// Toned to match the original's look: grey and off-white buildings with some brick,
// grey pavements, a pale road and a sky-blue sky.

import { SPECTRUM } from '../core/palette.js'

export const CHASE_PALETTE = {
  sky: '#5aaae6',
  ground: '#8e8e8e', // pavements and anything that isn't road
  road: '#d4d4d4',
  roadMarkings: '#1a1a1a',
  kerb: SPECTRUM.brightWhite,
  edge: '#1a1a1a', // outlines on buildings, garages and light heads
  windows: '#3c3c40',
  buildingColours: [
    '#eeece6', // near white
    '#dcdad4', // off-white
    '#c4c4c2', // light grey
    '#a8a8a8', // mid grey
    '#909294', // darker grey
    '#c9c0ae', // pale stone
    '#9c5a3c', // brick
    '#86492f' // darker brick
  ],
  // Faces looking straight at you are drawn a little darker, as the original shades them
  facingShade: 0.82,
  // Innocent cars are all black, as in the original
  traffic: {
    body: '#222224',
    glass: '#a9b8c4',
    outline: '#5c5c5c',
    tyre: '#0c0c0c',
    tail: '#e02020',
    head: '#f4f0c8',
    plateRear: '#e8c020',
    plateFront: '#e8e8e8',
    reversing: '#ffffff'
  },
  // The smugglers: blue delivery cars, the red armoured car, magenta hit cars
  delivery: {
    body: '#2c46b8',
    glass: '#a9b8c4',
    outline: '#18244a',
    tyre: '#0c0c0c',
    tail: '#e02020',
    head: '#f4f0c8',
    plateRear: '#e8c020',
    plateFront: '#e8e8e8',
    reversing: '#ffffff'
  },
  armoured: {
    body: '#b82424',
    glass: '#2a2a2e',
    outline: '#4a1010',
    tyre: '#0c0c0c',
    tail: '#ff4040',
    head: '#f4f0c8',
    plateRear: '#e8c020',
    plateFront: '#e8e8e8',
    reversing: '#ffffff'
  },
  hit: {
    body: '#b024b0',
    glass: '#2a2a2e',
    outline: '#4a104a',
    tyre: '#0c0c0c',
    tail: '#e02020',
    head: '#f4f0c8',
    plateRear: '#e8c020',
    plateFront: '#e8e8e8',
    reversing: '#ffffff'
  },
  wreck: {
    body: '#3a3a3a',
    glass: '#1a1a1a',
    outline: '#1a1a1a',
    tyre: '#0c0c0c',
    tail: '#5a2020',
    head: '#6a6a60',
    plateRear: '#6a6030',
    plateFront: '#6a6a6a',
    reversing: '#6a6a6a'
  },
  bullet: '#ffff60',
  lotus: {
    body: '#f0f0f0',
    glass: '#1c1c1e',
    outline: '#1a1a1a',
    tyre: '#0c0c0c',
    tail: '#ff2020',
    head: '#f4f0c8',
    plateRear: '#f0c818',
    plateFront: '#e8e8e8',
    reversing: '#ffffff'
  },
  cockpit: {
    dash: '#00c4c8',
    dashDark: '#007e84',
    frame: '#00a4aa',
    detail: '#000000',
    wheel: '#0a0a0a',
    wheelHighlight: '#3a3a3a',
    dialFace: '#000000',
    dialMarks: '#ffffff',
    needle: '#ffffff',
    lamps: { red: '#ff2020', magenta: '#ff20ff', green: '#20e020', amber: '#ffc020', off: '#204040' },
    penalty: '#ffff40',
    view: '#40ff40'
  },
  lightPole: SPECTRUM.brightWhite,
  lightOff: SPECTRUM.black,
  signals: { green: SPECTRUM.brightGreen, amber: SPECTRUM.brightYellow, red: SPECTRUM.brightRed },
  garage: SPECTRUM.brightYellow,
  zebraStripe: '#fafafa',
  beaconPole: '#e8e8e8',
  beaconGlobe: '#ff9a10',
  lampPost: '#6a6a6e',
  lampHead: '#f4f0d8',
  border: SPECTRUM.black,
  dashboard: {
    background: SPECTRUM.black,
    frame: SPECTRUM.blue,
    label: SPECTRUM.cyan,
    value: SPECTRUM.brightWhite,
    speed: SPECTRUM.brightYellow,
    bar: SPECTRUM.brightGreen,
    barHigh: SPECTRUM.brightRed,
    message: SPECTRUM.brightYellow,
    alert: SPECTRUM.brightRed
  }
}
