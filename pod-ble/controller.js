import {initialize, light, contact} from './messages.js'

// Both radio APIs supply DataViews, sometimes backed by a larger buffer.
export function bytes(view) {
  return new Uint8Array(view.buffer, view.byteOffset, view.byteLength)
}

export class Controller {
  #active
  #starting = false
  #state = 'idle'
  get state() { return this.#state }

  constructor(onState = () => {}, onEvent = () => {}) {
    this.onState = onState
    this.onEvent = onEvent
  }

  #change(state) {
    this.#state = state
    this.onState(state)
  }

  #finish(session, state) {
    if (!session || this.#active !== session) return
    this.#active = null
    try { return session.pod.close() }
    finally { this.#change(state) }
  }

  end() { return this.#finish(this.#active, 'disconnected') }

  async start(pod) {
    if (this.#active || this.#starting) throw Error('Session already in progress')
    this.#starting = true
    const session = {pod}
    this.#active = session
    const check = () => {
      if (this.#active !== session) throw Error('Session ended')
    }
    const advance = state => {
      check()
      this.#change(state)
      check()
    }
    try {
      advance('selected')
      const message = initialize(bytes(await pod.advertisement()))
      check()
      if (!message) throw Error('Initialization unavailable. Need five manufacturer bytes.')
      await pod.connect(() => this.#finish(session, 'disconnected'))
      advance('linked')
      await pod.initialize(message)
      advance('initialized')
      await pod.subscribe(frame => {
        // Diagnostics retain the exact notification alongside its interpretation.
        if (this.#active === session && this.state === 'ready') this.onEvent(contact(bytes(frame)), frame)
      })
      advance('ready')
    } catch (error) {
      await this.#finish(session, 'incomplete')
      throw error
    } finally {
      this.#starting = false
    }
  }

  async light(...args) {
    const session = this.#active
    if (!session || this.state !== 'ready') throw Error('Pod is not ready')
    if (session.writing) throw Error('Write in progress')
    const data = light(...args)
    session.writing = true
    try {
      await session.pod.write(data)
      if (this.#active !== session) throw Error('Session ended')
    } finally {
      session.writing = false
    }
  }
}
