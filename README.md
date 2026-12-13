# Spiritus Turbinis

## by Nick Rabone

A faithful recreation of Turbo Esprit (Durell, 1986, ZX Spectrum), built with Vite and vanilla JavaScript on Canvas 2D.

*Spiritus Turbinis*, "spirit of the whirlwind", is Turbo Esprit translated back into Latin.

## Running

```
npm install
npm run dev
```

## Current stage: city generator

The game currently boots straight into the city generator's top-down debug view.

Each of the four cities is built from a single seed, so the same seed always rebuilds the same city, street for street. Only the four seeds are saved (in localStorage), which is all Continue needs. New rolls four fresh seeds.

### Debug controls

| Key | Action |
| --- | --- |
| 1-4 | Show city 1-4 |
| R | Reroll just this city (new seed, saved) |
| N | Generate four new cities (asks Y/N first) |
| L | Toggle street labels |

Hover over a junction to see its name, number of roads, legal exits and any landmarks.

### What the generator guarantees

Every city is checked before it's accepted. If a check fails, the next attempt is derived from the same seed, so results stay deterministic.

- **No traps:** obeying one-way streets, you can get from any junction to any other.
- **Dead ends:** enough of them, because chasing a car into one makes it surrender.
- **City entrances:** one on each side, two-way, for smugglers arriving and escaping.
- **Meeting point:** the busiest junction nearest the middle, always with lights.
- **Garages:** spread across the city.
- **Hideouts:** four, far enough from the meeting point to give you time for a chase.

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
  main.js                  Boot and keyboard handling
  core/
    palette.js             ZX Spectrum colours
    rng.js                 Seeded random numbers
  city/
    cityConfig.js          Per-city complexity settings
    generator.js           Builds and validates a city from a seed
    streetGrid.js          Junctions, roads, one-way rules, connectivity checks
    trafficLights.js       Light timing
    cityNames.js           Invented town names
    seedStore.js           Saving/loading the four seeds (Continue / New)
  debug/
    cityDebugView.js       Top-down debug renderer
```

## Roadmap

1. ~~City generator with debug view~~
2. Traffic AI and lights, watched from above
3. The Lotus, driven top-down with the original controls (Q/A/O/P, hold Space + O/P to swing round corners and do three-point turns)
4. The pseudo-3D chase view
5. The smugglers: delivery cars, armoured car, hit cars, hideouts, HQ messages
6. Fuel, damage, garages, scoring, the map screen
7. The loading sequence (type LOAD ""), title screen with Continue / New, sound
