# Spiritus Turbinis

## by Nick Rabone

A faithful recreation of Turbo Esprit (Durell, 1986, ZX Spectrum), built with Vite and vanilla JavaScript on Canvas 2D.

*Spiritus Turbinis*, "spirit of the whirlwind", is Turbo Esprit translated back into Latin.

## Running

```
npm install
npm run dev
```

## Current stage: driving the Lotus

The game currently boots straight into a top-down debug view: you drive the Lotus round the city and its traffic, with the camera following you.

### Driving (the original's controls)

| Key | Action |
| --- | --- |
| Q | Accelerate |
| A | Brake. Hold at a standstill to engage reverse |
| O / P | Change lane left / right (only while moving) |
| Hold Space + O / P | Swing round 90 degrees left / right |
| Enter | Restart the Lotus at the city entrance |

Cursor keys also work for Q/A/O/P.

- **Swinging round** is how you take corners and do three-point turns: brake into reverse, swing, then go forward and swing again. A swing turns the car a fixed amount per distance travelled, so it only turns while moving and always draws the same tight arc at low speed. Above about 52 mph the arc widens sharply, so brake for corners or meet the kerb.
- **Lanes:** any road has two lanes for you, so you can overtake on the wrong side.
- **Hits:** the Lotus stops dead against kerbs and cars. Grinding against the same thing counts once.
- **Traffic** stops behind you, won't enter a junction you're in, and never spawns on top of you.
- The panel shows speed, heading, the street you're on, your lane, kerb hits, cars hit and red lights run.

Each of the four cities is built from a single seed, so the same seed always rebuilds the same city, street for street. Only the four seeds are saved (in localStorage), which is all Continue needs. New rolls four fresh seeds.

### Debug controls

| Key | Action |
| --- | --- |
| 1-4 | Show city 1-4 |
| C | Camera: follow the Lotus / whole city |
| R | Reroll just this city (new seed, saved) |
| N | Generate four new cities (asks Y/N first) |
| L | Toggle street labels |
| H | Hold (pause) / resume. Lights freeze too |
| F | Fast-forward x4 |
| + / - | Add / remove 10 cars |
| Click a car | Track it: heading, next move, lane, speed, waiting |

Hover over a junction to see its name, number of roads, legal exits and any landmarks.

### What the generator guarantees

Every city is checked before it's accepted. If a check fails, the next attempt is derived from the same seed, so results stay deterministic.

- **No traps:** obeying one-way streets, you can get from any junction to any other.
- **Dead ends:** enough of them, because chasing a car into one makes it surrender.
- **City entrances:** one on each side, two-way, for smugglers arriving and escaping.
- **Meeting point:** the busiest junction nearest the middle, always with lights.
- **Garages:** spread across the city.
- **Hideouts:** four, far enough from the meeting point to give you time for a chase.

### Traffic

Civilian cars are black, as in the original; only the smugglers will be coloured.

- **Drive on the left.** Two-way roads have one lane each way; one-way streets have two lanes. (`DRIVE_ON_LEFT` in `geometry.js` flips it.)
- **Lights.** Green, a one-second amber, then a short all-red so the junction clears. On amber, cars stop if they comfortably can. Each junction shows four dots on the corners drivers see on their near side as they arrive.
- **Junctions without lights.** First come, first served: a car only enters if nothing crossing its path is already in the junction or committed to entering it. That includes right turns across oncoming traffic and lane-crossing on one-way streets.
- **No blocking the box.** A car only enters a junction if there's room on the far side.
- **Queues.** Cars keep their distance, slow for corners and turn round at dead ends.
- **Gridlock breaker.** A car stuck for 30 seconds is quietly replaced. In testing this never triggered.

Headless test, 5 simulated minutes for each of the four cities from three seeds: no gridlocks and no overlapping cars. About 1% of junction crossings are amber-gamblers who committed on amber, but crossing traffic still waits for them.

### The four cities

| City | Grid | Character |
| --- | --- | --- |
| 1 | 10x8 | Regular grid, few one-way streets, plenty of garages |
| 2 | 12x10 | Some missing blocks, more one-way streets |
| 3 | 14x11 | Irregular blocks, dead ends, fewer garages |
| 4 | 16x12 | A maze of one-way streets, sparse fuel |

Tuning values are in `src/city/cityConfig.js`.

## Structure

```
src/
  main.js                  Boot, game loop and debug keys
  game.js                  One city in play: Lotus + traffic + the rules between them
  core/
    palette.js             ZX Spectrum colours
    rng.js                 Seeded random numbers
    collision.js           Rotated-rectangle overlap tests
  input/
    controls.js            Q A O P Space; Space+O/P swing vs lane change
  player/
    lotus.js               The player's car
  city/
    cityConfig.js          Per-city complexity settings
    generator.js           Builds and validates a city from a seed
    streetGrid.js          Junctions, roads, one-way rules, connectivity checks
    trafficLights.js       Light timing
    cityNames.js           Invented town names
    geometry.js            World units, lanes, drive-on-the-left
    roadMap.js             Is this point on the road? Which junction/street?
    seedStore.js           Saving/loading the four seeds (Continue / New)
  traffic/
    traffic.js             Civilian traffic: lanes, lights, give way, queues, turns
  debug/
    cityDebugView.js       Top-down debug renderer
```

## Roadmap

1. ~~City generator with debug view~~
2. ~~Traffic AI and lights, watched from above~~
3. ~~The Lotus, driven top-down with the original controls~~
4. The pseudo-3D chase view
5. The smugglers: delivery cars, armoured car, hit cars, hideouts, HQ messages
6. Fuel, damage, garages, scoring, the map screen
7. The loading sequence (type LOAD ""), title screen with Continue / New, sound
