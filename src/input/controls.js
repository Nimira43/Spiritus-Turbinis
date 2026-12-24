// The original's keys: Q accelerate, A brake/reverse, O left, P right, and fire
// (Space, or K as in the original's manual).
// Cursor keys work too, for comfort.
//
// Space + O/P swings the car round; O/P alone changes lane. The combination is decided
// at the moment a key goes down, so even a quick stab at the keys is never lost.

const BINDINGS = {
  accelerate: ['q', 'arrowup'],
  brake: ['a', 'arrowdown'],
  left: ['o', 'arrowleft'],
  right: ['p', 'arrowright'],
  fire: [' ', 'k']
}

const KEY_TO_ACTION = new Map(
  Object.entries(BINDINGS).flatMap(([action, keys]) => keys.map((key) => [key, action]))
)

export class Controls {
  constructor() {
    this.down = new Set()
    this.events = new Set() // one-shot commands waiting to be read

    window.addEventListener('keydown', (event) => {
      const action = KEY_TO_ACTION.get(event.key.toLowerCase())
      if (!action) return
      event.preventDefault()
      if (event.repeat || this.down.has(action)) return
      this.down.add(action)
      this.#onPress(action)
    })
    window.addEventListener('keyup', (event) => {
      const action = KEY_TO_ACTION.get(event.key.toLowerCase())
      if (action) this.down.delete(action)
    })
    window.addEventListener('blur', () => {
      this.down.clear()
      this.events.clear()
    })
  }

  #onPress(action) {
    const fireHeld = this.down.has('fire')
    if (action === 'left') this.events.add(fireHeld ? 'swingLeft' : 'laneLeft')
    else if (action === 'right') this.events.add(fireHeld ? 'swingRight' : 'laneRight')
    else if (action === 'fire') {
      // Space pressed while already holding a direction also swings
      if (this.down.has('left')) this.events.add('swingLeft')
      else if (this.down.has('right')) this.events.add('swingRight')
      else this.events.add('fire')
    }
  }

  #take(name) {
    const had = this.events.has(name)
    this.events.delete(name)
    return had
  }

  // What the car should do this step
  read() {
    return {
      accelerate: this.down.has('accelerate'),
      brake: this.down.has('brake'),
      swingLeft: this.#take('swingLeft'),
      swingRight: this.#take('swingRight'),
      laneLeft: this.#take('laneLeft'),
      laneRight: this.#take('laneRight'),
      firePressed: this.#take('fire')
    }
  }
}
