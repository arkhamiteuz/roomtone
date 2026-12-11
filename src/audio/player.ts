import { randomGenerator } from '../engine/ir'
import { SAMPLE_RATE, type Simulation } from '../engine/model'

export type Clip = 'snare' | 'groove'
function synthesize(context: AudioContext, clip: Clip) {
  const length = clip === 'snare' ? 1.65 : 4
  const data = context.createBuffer(1, Math.floor(length * context.sampleRate), context.sampleRate)
  const samples = data.getChannelData(0)
  const rng = randomGenerator(83)
  const tau = Math.PI * 2
  let previous = 0
  for (let i = 0; i < samples.length; i++) {
    const t = i / context.sampleRate
    const noise = rng() * 2 - 1
    const bright = noise - .8 * previous
    previous = noise
    if (clip === 'snare') {
      const beat = t < .78 ? t : t - .78
      const burst = Math.exp(-beat * 37) + (beat > .014 ? .35 * Math.exp(-(beat - .014) * 75) : 0)
      samples[i] = .36 * bright * burst + .3 * Math.sin(tau * 178 * beat) * Math.exp(-beat * 45)
    } else {
      const beat = t % .5, sub = t % .25, step = Math.floor(t / .25)
      const bass = [55, 55, 65.4, 55, 82.4, 73.4, 65.4, 49][step % 8]
      const kick = .48 * Math.sin(tau * (49 * beat + 3.7 * (1 - Math.exp(-beat * 43)))) * Math.exp(-beat * 15)
      const snare = Math.floor(t / .5) % 2 ? .23 * bright * Math.exp(-beat * 50) : 0
      const hat = bright * .12 * Math.exp(-sub * 65)
      const synth = (.7 * Math.sin(tau * bass * sub) + .23 * Math.sin(tau * bass * 2 * sub) + .07 * Math.sin(tau * bass * 3 * sub))
        * .32 * Math.min(1, sub * 130) * Math.exp(-sub * 10)
      samples[i] = (kick + snare + hat + synth) * Math.min(1, t * 2000, (length - t) * 100)
    }
  }
  return data
}

export class RoomAudio {
  private context?: AudioContext
  private input?: GainNode
  private dry?: GainNode
  private wet?: GainNode
  private wetFeed?: GainNode
  private room?: { node: ConvolverNode; gain: GainNode; start: number; level: number }
  private result?: Simulation
  private source?: AudioBufferSourceNode
  private current?: AudioBuffer
  private cache = new Map<Clip, AudioBuffer>()
  private mix = .7
  private wetMode = true
  private looping = false
  private startAt = 0
  private offset = 0
  onEnd?: () => void

  private setup() {
    if (this.context) return this.context
    let ctx: AudioContext
    try { ctx = new AudioContext({ sampleRate: SAMPLE_RATE }) }
    catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotSupportedError') throw error
      ctx = new AudioContext()
    }
    this.context = ctx
    this.input = ctx.createGain()
    this.dry = ctx.createGain()
    this.wet = ctx.createGain()
    this.wetFeed = ctx.createGain()
    this.wetFeed.channelCount = 1
    this.wetFeed.channelCountMode = 'explicit'
    this.input.connect(this.wetFeed)
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -3
    limiter.ratio.value = 8
    this.input.connect(this.dry).connect(limiter)
    this.wet.connect(limiter)
    limiter.connect(ctx.destination)
    this.updateMix()
    if (this.result) this.setIR(this.result)
    return ctx
  }

  setIR(result: Simulation) {
    this.result = result
    const ctx = this.context
    if (!ctx || !this.wetFeed || !this.wet) return
    const ratio = result.sampleRate / ctx.sampleRate
    const buffer = ctx.createBuffer(2, Math.ceil(result.ir[0].length / ratio), ctx.sampleRate)
    result.ir.forEach((channel, index) => {
      const samples = buffer.getChannelData(index)
      if (ratio === 1) { samples.set(channel); return }
      for (let i = 0; i < samples.length; i++) {
        const position = i * ratio
        const left = Math.floor(position)
        const right = Math.min(left + 1, channel.length - 1)
        samples[i] = (channel[left] + (channel[right] - channel[left]) * (position - left)) * ratio
      }
    })
    const node = ctx.createConvolver(), gain = ctx.createGain()
    node.normalize = false
    node.buffer = buffer
    this.wetFeed.connect(node).connect(gain).connect(this.wet)
    const energy = result.ir.reduce((total, channel) => total + channel.reduce((sum, sample) => sum + sample * sample, 0), 0)
    const auditionGain = Math.min(1.5, .8 / Math.sqrt(Math.max(.001, energy / 2)))
    const now = ctx.currentTime
    const fade = .045
    const previous = this.room
    gain.gain.setValueAtTime(previous ? 0 : auditionGain, now)
    if (previous) gain.gain.linearRampToValueAtTime(auditionGain, now + fade)
    if (previous) {
      // Reconstruct the active fade so browsers without cancelAndHoldAtTime
      // can replace the room response while a source is playing.
      const level = previous.level * Math.max(0, Math.min(1, (now - previous.start) / fade))
      const param = previous.gain.gain
      param.cancelScheduledValues(now)
      param.setValueAtTime(level, now)
      param.linearRampToValueAtTime(0, now + fade)
      window.setTimeout(() => {
        this.wetFeed?.disconnect(previous.node)
        previous.node.disconnect()
        previous.gain.disconnect()
      }, 100)
    }
    this.room = { node, gain, start: previous ? now : now - fade, level: auditionGain }
    this.updateMix()
  }

  settings(wetMode: boolean, mix: number) { this.wetMode = wetMode; this.mix = mix; this.updateMix() }

  private updateMix() {
    if (!this.context || !this.dry || !this.wet) return
    const angle = (this.wetMode && this.room ? this.mix : 0) * Math.PI / 2
    this.dry.gain.setTargetAtTime(Math.cos(angle), this.context.currentTime, .012)
    this.wet.gain.setTargetAtTime(Math.sin(angle), this.context.currentTime, .012)
  }

  setLoop(looping: boolean) {
    const previousPosition = this.elapsed
    this.looping = looping
    if (this.source && this.context) {
      this.source.loop = looping
      this.offset = previousPosition
      this.startAt = this.context.currentTime
    }
  }

  async decode(file: File) {
    const context = this.setup()
    await context.resume()
    return context.decodeAudioData(await file.arrayBuffer())
  }

  async play(clip: Clip | AudioBuffer) {
    const context = this.setup()
    await context.resume()
    let buffer = typeof clip === 'string' ? this.cache.get(clip) : clip
    if (!buffer && typeof clip === 'string') {
      buffer = synthesize(context, clip)
      this.cache.set(clip, buffer)
    }
    if (!buffer) return
    if (buffer !== this.current) { this.offset = 0; this.current = buffer }
    if (this.source) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = this.looping
    source.connect(this.input!)
    this.source = source
    this.startAt = context.currentTime
    source.onended = () => {
      if (source !== this.source) return
      source.disconnect()
      this.source = undefined
      this.offset = 0
      this.onEnd?.()
    }
    source.start(0, this.offset)
  }

  pause() {
    if (!this.source || !this.context) return
    this.offset = Math.min(this.current?.duration ?? 0, this.elapsed)
    const source = this.source
    this.source = undefined
    source.stop()
    source.disconnect()
  }

  reset() { this.pause(); this.offset = 0 }
  get elapsed() {
    const elapsed = this.offset + (this.source && this.context ? this.context.currentTime - this.startAt : 0)
    return this.looping && this.duration > 0 ? elapsed % this.duration : Math.min(this.duration, elapsed)
  }
  get duration() { return this.current?.duration ?? 0 }
  dispose() { this.reset(); void this.context?.close() }
}
