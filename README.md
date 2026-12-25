# Spiritus Turbinis

A faithful(ish) recreation of Turbo Esprit (Durell, 1986, ZX Spectrum), built with Vite and vanilla JavaScript on Canvas 2D.

*Spiritus Turbinis*, "spirit of the whirlwind", is Turbo Esprit translated back into Latin.

## Running

```
npm install
npm run dev
```

## Playing

1. **Start-up:** the Spectrum's copyright screen, then type `LOAD ""` and press Enter. J gives LOAD in one key press, as on the real keyboard; type anything else and you get "C NONSENSE IN BASIC". The tape then loads: red/cyan pilot stripes, the blue/yellow flicker of data, the picture arriving a pixel-row at a time in the Spectrum's own order, then the colours washing in. Space or Enter skips the load; Escape skips the whole start-up.
2. **Title screen:** press 1-4 to play one of your four cities (they're kept between visits), N for four brand-new ones (asks Y/N first), I to choose the view, S for sound.
3. **In the city:** catch the smugglers (see below). Escape goes back to the title; so does Enter after GAME OVER.

### Controls (the original's)

| Key | Action |
| --- | --- |
| Q | Accelerate |
| A | Brake. Hold at a standstill to engage reverse |
| O / P | Change lane left / right (only while moving) |
| Hold Space + O / P | Swing round 90 degrees left / right: corners and three-point turns |
| Space or K (tap) | Fire |
| M | Map (the game carries on while you look) |
| I | Behind-the-car view / cockpit view |
| R, or the Reset Car button | Put the Lotus back on the nearest road, in a lane, facing along the street |
| H | Hold (pause) |
| S | Sound on/off |
| Escape | Back to the title screen |

Cursor keys also work for Q/A/O/P. Press F11 for full screen.

- **Swinging round** turns the car a fixed amount per distance travelled, so it only turns while moving and always draws the same tight arc at low speed. Above about 52 mph the arc widens sharply, so brake for corners or meet the kerb. A blocked swing can still creep straight along the car's current angle, and swinging the other way mid-swing turns you back. If a corner still goes wrong, Reset Car.
- **Lanes:** any road has two lanes for you, so you can overtake on the wrong side.
- **Hits:** the Lotus stops dead against kerbs and cars. Grinding against the same thing counts once.
- **Traffic** stops behind you, won't enter a junction you're in, and never spawns on top of you.

### The views

The street is drawn at the Spectrum's own 256x192 and scaled up "sharp" to fill the window with a thin border: a whole-number nearest-neighbour blow-up, then only the small remaining step smoothed.

- **Behind the car (default):** the camera turns with the Lotus through swings and pulls in so it never ends up inside a building on a tight corner. The dashboard shows speed, heading, score, penalty, cars left, location, and fuel and temperature bars, with a message strip.
- **Cockpit (I):** the original's driver's-seat view. It has windscreen pillars, a cyan dash with a rev counter and speedometer, fuel and temperature gauges and warning lamps, a steering wheel that turns as you swing and change lanes, the PENALTY / SCORE line, and a compass view ("NORTH VIEW") that becomes the message line.
- **3D city:** buildings with windows (merging where roads are missing, plus a ring round the city's edge), road markings, zebra crossings with Belisha beacons, lamp posts, garages, and traffic lights on the near-side corners showing the live signal. Small things beside buildings (cars, pedestrians, posts) are drawn in line-of-sight order, so they hide behind corners but never vanish into the wall they're beside.
- **Cars:** built from side profiles extruded across their width (`src/view/vehicleModels.js`), with wheels, glass, lights and plates, sorted, culled and shaded. Civilian traffic is all black, as in the original: saloons, hatchbacks, estates and vans.
- **Colours** live in `src/view/chasePalette.js`. **Text** is a hand-drawn 5x7 bitmap font (`src/view/pixelText.js`).

### Sound

All generated in the browser, beeper-style, with no sound files. You get an engine note that follows the revs (and misfires with a fault), gunfire, the hit men's BANG!, crashes, chimes for HQ messages, beeps for alerts, the game-over tune, and the tape-loading tones. S toggles it.

### Debug view (V)

A top-down view of the city and everything in it. C switches the camera between following the Lotus and the whole city, and L toggles street labels. Click a car to track it; hover over a junction to see its details. Type `spiritus` in the browser console to poke at the running game.

### The cities

Each of the four cities is built from a single seed, so the same seed always rebuilds the same city, street for street. Only the four seeds are saved (in localStorage), which is all Continue needs; New rolls four fresh seeds.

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

### The smugglers (from the original's manual)

- **The operation:** a red armoured supply car arrives ("ARMOURED CAR SEEN ON E:9") and circles the centre. Four blue delivery cars come in one at a time ("DRUG CAR SEEN ON ...") and park near the centre. The armoured car pulls in beside each one ("DRUGS EXCHANGED"), then the delivery car runs for its own hideout ("DRUG CAR IN HIDING"). After the fourth pickup the armoured car runs for the city edge ("ARMOURED CAR RUNNING" / "ARMOURED CAR ESCAPED"). Smugglers ignore traffic lights, and will U-turn to reach their meeting place.
- **Stopping them:**
  - Bump them from behind at speed: more than four bumps and they surrender. It doesn't count from the front or while they're stuck in a queue.
  - Chase a fleeing car into a dead end and it surrenders.
  - Shoot them with Space or K (the original's fire key). Shooting stops anything but the armoured car, but scores far less than a capture.
- **Timing:**
  - Stop a delivery car before its pickup and it scores less.
  - Stop the armoured car early and no more deliveries come.
  - Drive past a delivery car waiting for its pickup and it drives off, so watch from a distance.
  - Fleeing cars panic when you're close and start taking random turns, which is how they end up in dead ends.
- **Hit cars:** magenta and very fast, they hunt you down. If one passes on your right: "BANG!". If it hits, "LOTUS INCAPACITATED" and you swerve for the kerb.
- **Scores** (provisional):
  - Delivery car caught after pickup 1000, before 300; shot after pickup 250, before 75.
  - Armoured car caught after the last pickup 5000, early 1500.
  - Hit car caught 600, shot 400.
  - Shooting an innocent car is a 50 penalty.
- **Next consignment:** when the operation's over you get a summary, and a new one starts 12 seconds later.
- **The map (M):** shows the streets, garages as petrol pumps, four-dot traffic lights, one-way arrows, and flashing circles for you and the smugglers. The game keeps running while you look.
- **Start:** you begin near the centre, as in the original.

### The car: fuel, engine and four Lotus cars (from the original's manual)

- **Four Lotus cars per game.** A crashed car (hitting the kerb or a car at over about 98 mph), a seized engine, or an empty tank loses one, and a replacement arrives after a moment ("NEW LOTUS - 3 CARS LEFT", "LAST LOTUS!"). Lose the fourth and it's GAME OVER: press Enter for a new game.
- **Fuel, E to F.** Burns faster the harder you drive: about 6 minutes at 50 mph, under 2½ flat out. "FUEL LOW", then "OUT OF FUEL", and once you roll to a stop the car is abandoned.
- **Garages.** Stop beside the petrol pumps (in the lane on the garage's side) to refuel slowly ("REFUELLING", "TANK FULL"). Stay 3 seconds to fix an engine fault ("ENGINE REPAIRED").
- **Engine.** A hit car's bullet can cause an "ENGINE FAULT": the engine misfires (less power, the odd cut-out) and the temperature climbs from C to H. Next comes "ENGINE OVER-HEATING", then "ENGINE SEIZED". Driving gently buys time to reach a garage.
- **Gauges.** In the cockpit: a FUEL (E-F) and TEMP (C-H) gauge in each side panel, lamps for low fuel, hits, engine fault and reverse/drive, and little Lotus shapes for the cars left. Behind the car: FUEL and TEMP bars, plus SCORE, PENALTY and CARS.

### Pedestrians

"Give pedestrians the right of way at crossings." (The original's manual.)

- **Pavements:** people walk them all round the city, turning corners, round dead ends, and round junctions where a road is missing. They only step into the road on a zebra crossing.
- **Zebra crossings:** about a third of road segments have one, marked with Belisha beacons on both kerbs. Pedestrians wait at the kerb for a gap: no moving car close by and nothing sitting on the crossing. Once they're on it, traffic stops for them. Lamp posts line the kerbs.
- **Penalties** (provisional): knocking someone down 100, driving over a crossing someone's on 25, hitting a car 50, jumping a red 20, hitting the kerb 10. The penalty shows in both views.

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
  main.js                  Start-up, title, game loop and keys
  screens/
    intro.js               Copyright screen, LOAD "", the tape load
    loadingPicture.js      The loading picture, with Spectrum colour clash
    title.js               Title screen: choose a city, new cities, options
  audio/
    sound.js               Beeper-style sound, generated in the browser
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
  mission/
    mission.js             The smuggling operation, hit cars, surrenders and scoring
  pedestrians/
    pedestrians.js         Pavement network, zebra crossings, people walking and crossing
    cityNames.js           Invented town names
    geometry.js            World units, lanes, drive-on-the-left
    roadMap.js             Is this point on the road? Which junction/street?
    seedStore.js           Saving/loading the four seeds (Continue / New)
  traffic/
    traffic.js             Civilian traffic: lanes, lights, give way, queues, turns
  view/
    chaseView.js           The chase view and dashboard, drawn at 256x192
    presentScreen.js       Puts the 256x192 screen in the window, sharp, with its border
    mapView.js             The map screen (M)
    cockpit.js             The cockpit overlay: dash, dials, lamps, wheel
    vehicleModels.js       Vehicle shapes as side profiles; traffic mix
    vehicleRenderer.js     Draws a vehicle model: cull, sort, shade
    cityScene.js           A city's 3D dressing: roads, markings, buildings, garages, light posts
    projector.js           Camera, near-plane clipping and projection
    chasePalette.js        Chase-view colours
    pixelText.js           Crisp text for the low-res screen
  debug/
    cityDebugView.js       Top-down debug renderer
```

## Roadmap

All seven stages are done.


1. ~~City generator with debug view~~
2. ~~Traffic AI and lights, watched from above~~
3. ~~The Lotus, driven top-down with the original controls~~
4. ~~The chase view~~
5. ~~The smugglers: delivery cars, armoured car, hit cars, hideouts, HQ messages~~
6. ~~Fuel, damage, garages, scoring, the map screen~~
7. ~~The loading sequence (type LOAD ""), title screen with Continue / New, sound~~
