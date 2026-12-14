// Invented British-sounding town names, built from two halves

const PREFIXES = [
  'Ash', 'Black', 'Brack', 'Bram', 'Cald', 'Carr', 'Chel', 'Coln', 'Dun', 'East', 'Elm', 'Fair',
  'Gal', 'Hard', 'Harl', 'Hol', 'Kings', 'Lang', 'Marl', 'Mid', 'Nor', 'Old', 'Pen', 'Rad',
  'Red', 'Ros', 'Salt', 'Stan', 'Stock', 'Thorn', 'Wal', 'West', 'Whit', 'Wick', 'Wren'
]

const SUFFIXES = [
  'bury', 'by', 'caster', 'chester', 'field', 'ford', 'gate', 'ham', 'haven', 'ley',
  'minster', 'mouth', 'port', 'stead', 'ton', 'wick', 'worth', 'well', 'mere', 'borough'
]

export function makeCityName(rng) {
  return rng.pick(PREFIXES) + rng.pick(SUFFIXES)
}
