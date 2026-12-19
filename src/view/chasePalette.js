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
  trafficBody: SPECTRUM.black,
  trafficOutline: SPECTRUM.brightWhite,
  glass: SPECTRUM.cyan,
  lotusBody: SPECTRUM.brightWhite,
  lotusOutline: SPECTRUM.black,
  lotusGlass: SPECTRUM.black,
  rearLights: SPECTRUM.brightRed,
  reversingLights: SPECTRUM.brightWhite,
  lightPole: SPECTRUM.brightWhite,
  lightOff: SPECTRUM.black,
  signals: { green: SPECTRUM.brightGreen, amber: SPECTRUM.brightYellow, red: SPECTRUM.brightRed },
  garage: SPECTRUM.brightYellow,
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
