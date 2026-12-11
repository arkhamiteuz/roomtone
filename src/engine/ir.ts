import { SAMPLE_RATE, type Bands } from './model'

export const BIN = .005
export const BINS = 1000
export const frequency = [125, 1000, 4000]
const weights = [.24, .38, .38]
export type Arrival = { time: number; energy: Bands; pan: number; direct?: boolean; polarity?: number }

export function randomGenerator(seed: number) {
  return () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 4294967296
  }
}
function filter(hz: number, q: number) {
  const w = 2 * Math.PI * hz / SAMPLE_RATE, a = Math.sin(w) / (2 * q)
  const gain = a / (1 + a), c1 = 2 * Math.cos(w) / (1 + a), c2 = (1 - a) / (1 + a)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return (x: number) => {
    const y = gain * (x - x2) + c1 * y1 - c2 * y2
    x2 = x1; x1 = x; y2 = y1; y1 = y
    return y
  }
}
function kernels() {
  return frequency.map(hz => {
    const process = filter(hz, .8)
    const data = Float32Array.from({ length: Math.ceil(7 * SAMPLE_RATE / hz) }, (_, i) => process(i === 0 ? 1 : 0))
    const norm = Math.sqrt(data.reduce((sum, v) => sum + v * v, 0))
    return data.map(v => v / norm)
  })
}
function add(buffer: Float32Array, index: number, value: number) {
  const i = Math.floor(index), fraction = index - i
  if (i >= 0 && i < buffer.length) buffer[i] += value * (1 - fraction)
  if (i + 1 >= 0 && i + 1 < buffer.length) buffer[i + 1] += value * fraction
}
export function buildIR(arrivals: Arrival[], field: Float32Array, capture: Float32Array, rt: Bands, directTime: number): [Float32Array, Float32Array] {
  const duration = Math.min(4.95, Math.max(.55, ...rt.map(t => t * 1.25), ...arrivals.map(a => a.time + .1)))
  const length = Math.ceil(duration * SAMPLE_RATE), impulse = kernels()
  const ir: [Float32Array, Float32Array] = [new Float32Array(length), new Float32Array(length)]
  for (const arrival of arrivals) {
    const start = arrival.time * SAMPLE_RATE
    ir.forEach((buffer, ch) => {
      const pan = Math.sqrt((1 + (ch === 0 ? -arrival.pan : arrival.pan)) / 2)
      if (arrival.direct) {
        add(buffer, start, Math.sqrt(arrival.energy.reduce((sum, v, b) => sum + v * weights[b], 0)) * pan)
      } else impulse.forEach((kernel, band) => {
        const amplitude = Math.sqrt(arrival.energy[band] * weights[band]) * pan * (arrival.polarity ?? 1)
        for (let i = 0; i < kernel.length; i++) add(buffer, start + i, kernel[i] * amplitude)
      })
    })
  }
  const mixStart = directTime + .026, mixEnd = directTime + .072
  for (let band = 0; band < 3; band++) {
    const modeled = new Float32Array(BINS), received = new Float32Array(BINS)
    let modelSum = 0, receiverSum = 0
    for (let i = 0; i < BINS; i++) {
      if (i * BIN < mixStart) continue
      for (let k = -3; k <= 3; k++) {
        const idx = Math.max(0, Math.min(BINS - 1, i + k))
        modeled[i] += field[idx * 3 + band] * (4 - Math.abs(k)) / 16
        received[i] += capture[idx * 3 + band] * (4 - Math.abs(k)) / 16
      }
      modelSum += modeled[i]
      receiverSum += received[i]
    }
    // Measured microphone arrivals set the tail level. Room-wide ray survival
    // fills sparse time bins without fabricating an independent reverb decay.
    const level = receiverSum / Math.max(1e-12, modelSum)
    ir.forEach((buffer, ch) => {
      const rng = randomGenerator(9109 + ch * 197 + band * 1709)
      const process = filter(frequency[band], .76)
      const response = filter(frequency[band], .76)
      let filterEnergy = 0
      for (let i = 0; i < impulse[band].length; i++) filterEnergy += response(i === 0 ? 1 : 0) ** 2
      const interval = 32, variance = filterEnergy / interval
      let pulse = 0, sign = 1
      for (let i = 0; i < length; i++) {
        if (i % interval === 0) {
          pulse = i + Math.floor(rng() * interval)
          sign = rng() < .5 ? -1 : 1
        }
        const noise = process(i === pulse ? sign : 0)
        const time = i / SAMPLE_RATE, bin = time / BIN, j = Math.floor(bin)
        if (time < mixStart || j + 1 >= BINS) continue
        const fraction = bin - j
        const e0 = .65 * modeled[j] * level + .35 * received[j]
        const e1 = .65 * modeled[j + 1] * level + .35 * received[j + 1]
        const envelope = Math.min(1, (time - mixStart) / (mixEnd - mixStart))
        const energy = (e0 * (1 - fraction) + e1 * fraction) * weights[band] / (BIN * SAMPLE_RATE * 2)
        buffer[i] += noise * envelope * Math.min(1, (length - i - 1) / (SAMPLE_RATE * .04)) * Math.sqrt(energy / variance)
      }
    })
  }
  let peak = 0
  for (const channel of ir) for (const sample of channel) peak = Math.max(peak, Math.abs(sample))
  if (peak > .9) for (const channel of ir) for (let i = 0; i < length; i++) channel[i] *= .9 / peak
  return ir
}
export function integrated(energy: Float32Array) {
  const curve = new Float32Array(energy.length)
  let remaining = 0
  for (let i = energy.length - 1; i >= 0; i--) {
    remaining += energy[i]
    curve[i] = remaining
  }
  return curve
}
export function decayTime(curve: Float32Array, step: number, upper: number, lower: number) {
  let count = 0, x = 0, y = 0, xx = 0, xy = 0
  for (let i = 0; i < curve.length && curve[i] > 0; i++) {
    const db = 10 * Math.log10(curve[i] / curve[0])
    if (db > upper || db < lower) continue
    const t = i * step
    count++; x += t; y += db; xx += t * t; xy += t * db
  }
  const slope = (count * xy - x * y) / (count * xx - x * x)
  return count >= 3 && slope < 0 ? -60 / slope : 0
}
export function irMetrics(ir: [Float32Array, Float32Array], onset: number) {
  const start = Math.max(0, Math.floor(onset * SAMPLE_RATE)), window = 44
  const power = new Float32Array(Math.ceil((ir[0].length - start) / window))
  let early = 0, late = 0
  for (let i = start; i < ir[0].length; i++) {
    const e = ir[0][i] ** 2 + ir[1][i] ** 2
    power[Math.floor((i - start) / window)] += e
    if ((i - start) / SAMPLE_RATE < .08) early += e
    else late += e
  }
  const curve = integrated(power)
  return { edt: decayTime(curve, window / SAMPLE_RATE, 0, -10), clarity: 10 * Math.log10((early + 1e-12) / (late + 1e-12)) }
}
