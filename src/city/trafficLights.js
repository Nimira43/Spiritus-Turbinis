// Lights alternate between north–south and east–west traffic,
// with a short amber before each change. Each junction has its own offset.

export const LIGHT_CYCLE = 8

export function lightState(light, time) {
  const t = (time + light.offset) % LIGHT_CYCLE
  if (t < 3.5) return { ns: 'green', ew: 'red' }
  if (t < 4) return { ns: 'amber', ew: 'red' }
  if (t < 7.5) return { ns: 'red', ew: 'green' }
  return { ns: 'red', ew: 'amber' }
}
