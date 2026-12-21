export function initialize(data) {
  if (!(data instanceof Uint8Array) || data.length < 5) return null
  const start = data.length - 5
  const mask = 0xedb88321 + data[start] % 50
  const input = new DataView(data.buffer, data.byteOffset + start + 1, 4)
  let word = ~input.getUint32(0, true) >>> 0
  for (let bit = 0; bit < 32; bit++) {
    word = ((word >>> 1) ^ ((word & 1) ? mask : 0)) >>> 0
  }
  const product = Math.imul(~word, 9) >>> 0
  const result = Math.imul(product ^ (product >>> 11), 32769) >>> 0
  const message = Uint8Array.of(0x73, 0x65, 0x61, 0, 0, 0, 0)
  new DataView(message.buffer).setUint32(3, result, true)
  return message
}

export function light(red, green, blue, off = false) {
  if (![red, green, blue].every(n => Number.isInteger(n) && n >= 0 && n <= 255))
    throw new RangeError('Each intensity must be an integer from 0 through 255')
  if (typeof off !== 'boolean') throw new TypeError('Expected a boolean contact setting')
  return off ? Uint8Array.of(green, blue, red, 1) : Uint8Array.of(green, blue, red)
}

export function contact(frame) {
  if (!(frame instanceof Uint8Array) || frame.length !== 8)
    return {kind:'diagnostic', reason:'Expected eight bytes'}
  const state = frame[0]
  if (state === 0) return {kind:'dark'}
  if (state !== 0x21 && state !== 0x25)
    return {kind:'diagnostic', reason:'Unknown state 0x' + state.toString(16)}
  const ms = new DataView(frame.buffer, frame.byteOffset, 8).getUint32(1, true)
  return {kind:'lit', off:state === 0x25, ms}
}
