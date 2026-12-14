// Lights alternate between north–south and east–west traffic: green, a one-second
// amber, then a short all-red so the junction clears before the other way goes.
// Each junction has its own offset so the city doesn't change in lockstep.

export const LIGHT_CYCLE = 10

export function lightState(light, time) {
  const t = (time + light.offset) % LIGHT_CYCLE
  if (t < 3.5) return { ns: 'green', ew: 'red' }
  if (t < 4.5) return { ns: 'amber', ew: 'red' }
  if (t < 5) return { ns: 'red', ew: 'red' }
  if (t < 8.5) return { ns: 'red', ew: 'green' }
  if (t < 9.5) return { ns: 'red', ew: 'amber' }
  return { ns: 'red', ew: 'red' }
}
