// Four cities of increasing complexity, as in the original.
// Grid sizes are in junctions.

export const CITY_CONFIGS = [
  {
    level: 1,
    width: 10,
    height: 8,
    removeChance: 0.08,
    allowVanishingJunctions: false,
    minDeadEnds: 2,
    maxDeadEnds: 4,
    oneWayChance: 0.12,
    lightChance: 0.3,
    garageCount: 5,
    hideoutMinFraction: 0.5
  },
  {
    level: 2,
    width: 12,
    height: 10,
    removeChance: 0.15,
    allowVanishingJunctions: false,
    minDeadEnds: 3,
    maxDeadEnds: 6,
    oneWayChance: 0.28,
    lightChance: 0.26,
    garageCount: 4,
    hideoutMinFraction: 0.55
  },
  {
    level: 3,
    width: 14,
    height: 11,
    removeChance: 0.22,
    allowVanishingJunctions: true,
    minDeadEnds: 5,
    maxDeadEnds: 9,
    oneWayChance: 0.4,
    lightChance: 0.22,
    garageCount: 4,
    hideoutMinFraction: 0.6
  },
  {
    level: 4,
    width: 16,
    height: 12,
    removeChance: 0.28,
    allowVanishingJunctions: true,
    minDeadEnds: 6,
    maxDeadEnds: 12,
    oneWayChance: 0.55,
    lightChance: 0.2,
    garageCount: 3,
    hideoutMinFraction: 0.65
  }
]

export const CITY_COUNT = CITY_CONFIGS.length
