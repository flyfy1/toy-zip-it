// Zip It: every sound, synthesised. The zip voice's pitch is the tooth rate (2 |v| / P per second, both sides),
// so it follows the hand the way a real zip does; each layer's zip has its own formants.
type Formants = { f1: number; q1: number; f2: number; q2: number; saw: number; noise: number }
export const FORMANTS: Formants[] = [
  { f1: 1150, q1: 4, f2: 2500, q2: 3, saw: 1, noise: 1 }, // puffer: moulded plastic, hollow and clacky
  { f1: 2800, q1: 1.5, f2: 5200, q2: 1.2, saw: 0.5, noise: 2 }, // fleece: nylon coil, soft and hissy
  { f1: 2300, q1: 6, f2: 4700, q2: 5, saw: 1, noise: 1 }, // vest: brass, bright
  { f1: 1900, q1: 5, f2: 3900, q2: 4, saw: 1, noise: 1 }, // cardi: nickel, dry
]

class Sfx {
  ctx: AudioContext | null = null
  private out: GainNode | null = null
  private noiseBuf: AudioBuffer | null = null
  // the continuous zip voice
  private saw: OscillatorNode | null = null
  private sawG: GainNode | null = null
  private bp1: BiquadFilterNode | null = null
  private bp2: BiquadFilterNode | null = null
  private nz: AudioBufferSourceNode | null = null
  private nzG: GainNode | null = null
  private voice: GainNode | null = null
  // the snag's creak
  private creakF: BiquadFilterNode | null = null
  private creakG: GainNode | null = null
  private phase = 0 // teeth passed, for the slow clicks
  private jitT = 0
  private jit = 1

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AC) return
      const ctx = new AC()
      const comp = ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.ratio.value = 4
      const out = ctx.createGain()
      out.gain.value = 0.9
      out.connect(comp).connect(ctx.destination)
      const len = ctx.sampleRate * 2
      const buf = ctx.createBuffer(1, len, ctx.sampleRate)
      const d = buf.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
      this.ctx = ctx
      this.out = out
      this.noiseBuf = buf
      this.build()
    }
    if (this.ctx.state !== 'running') void this.ctx.resume()
  }

  get ok() {
    return !!this.ctx && this.ctx.state === 'running'
  }

  private build() {
    const ctx = this.ctx!
    this.voice = ctx.createGain()
    this.voice.gain.value = 0
    this.voice.connect(this.out!)
    this.saw = ctx.createOscillator()
    this.saw.type = 'sawtooth'
    this.saw.frequency.value = 200
    this.sawG = ctx.createGain()
    this.bp1 = ctx.createBiquadFilter()
    this.bp2 = ctx.createBiquadFilter()
    this.bp1.type = this.bp2.type = 'bandpass'
    this.saw.connect(this.sawG)
    this.sawG.connect(this.bp1).connect(this.voice)
    this.sawG.connect(this.bp2).connect(this.voice)
    this.nz = ctx.createBufferSource()
    this.nz.buffer = this.noiseBuf
    this.nz.loop = true
    const nbp = ctx.createBiquadFilter()
    nbp.type = 'bandpass'
    nbp.frequency.value = 5000
    nbp.Q.value = 0.8
    this.nzG = ctx.createGain()
    this.nz.connect(nbp).connect(this.nzG).connect(this.voice)
    this.saw.start()
    this.nz.start()
    // creak: narrow-band noise
    const cz = ctx.createBufferSource()
    cz.buffer = this.noiseBuf
    cz.loop = true
    this.creakF = ctx.createBiquadFilter()
    this.creakF.type = 'bandpass'
    this.creakF.Q.value = 28
    this.creakF.frequency.value = 500
    this.creakG = ctx.createGain()
    this.creakG.gain.value = 0
    cz.connect(this.creakF).connect(this.creakG).connect(this.out!)
    cz.start()
  }

  /** Every frame: the slider's speed (px/s, + down), the layer, the pitch P (px), dt (s). */
  zip(v: number, layer: number, P: number, dt: number) {
    if (!this.ok || !this.voice) return
    const ctx = this.ctx!
    const t = ctx.currentTime
    const F = FORMANTS[Math.min(3, Math.max(0, layer))]
    const closing = v < 0
    const fm = closing ? 1.12 : 1
    const f = (2 * Math.abs(v)) / P
    // the slow end: one click per tooth
    const cont = Math.min(1, Math.max(0, (f - 30) / 15))
    if (f > 0.5 && cont < 1) {
      this.phase += f * dt
      let n = 0
      while (this.phase >= 1 && n < 4) {
        this.phase -= 1
        this.click(F.f1 * fm, 0.1 * (1 - cont), (n * dt) / 4)
        n++
      }
    } else this.phase = 0
    // the fast end: a buzz at the tooth rate
    this.jitT += dt
    if (this.jitT > 0.02) {
      this.jitT = 0
      this.jit = 1 + (Math.random() - 0.5) * 0.06
    }
    const g = cont * 0.2 * Math.min(1, Math.max(0.15, Math.abs(v) / 1800))
    this.saw!.frequency.setTargetAtTime(Math.max(20, f * this.jit), t, 0.008)
    this.bp1!.frequency.setTargetAtTime(F.f1 * fm, t, 0.02)
    this.bp1!.Q.value = F.q1
    this.bp2!.frequency.setTargetAtTime(F.f2 * fm, t, 0.02)
    this.bp2!.Q.value = F.q2
    this.sawG!.gain.setTargetAtTime(F.saw, t, 0.02)
    this.nzG!.gain.setTargetAtTime(0.3 * F.noise * (closing ? 0.7 : 1), t, 0.02)
    this.voice.gain.setTargetAtTime(f > 1 ? g : 0, t, 0.012)
  }

  /** Silence the voice (hidden tab, idle). */
  hush() {
    if (!this.ctx || !this.voice) return
    this.voice.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02)
    this.creakG!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03)
  }

  private noise(o: { dur: number; gain: number; type: BiquadFilterType; freq: number; q?: number; freqEnd?: number; delay?: number }) {
    if (!this.ok) return
    const ctx = this.ctx!
    const t0 = ctx.currentTime + (o.delay ?? 0)
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    const f = ctx.createBiquadFilter()
    f.type = o.type
    f.frequency.setValueAtTime(o.freq, t0)
    if (o.freqEnd) f.frequency.exponentialRampToValueAtTime(o.freqEnd, t0 + o.dur)
    f.Q.value = o.q ?? 1
    const g = ctx.createGain()
    g.gain.setValueAtTime(o.gain, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur)
    src.connect(f).connect(g).connect(this.out!)
    src.start(t0, Math.random() * 1.5)
    src.stop(t0 + o.dur + 0.02)
  }

  private tone(freq: number, dur: number, gain: number, delay = 0, type: OscillatorType = 'sine') {
    if (!this.ok) return
    const ctx = this.ctx!
    const t0 = ctx.currentTime + delay
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g).connect(this.out!)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  }

  click(freq: number, gain = 0.1, delay = 0) {
    this.noise({ dur: 0.003 + 0.004, gain, type: 'bandpass', freq, q: 3, delay })
  }
  /** pointerdown: the slider seats. */
  seat(layer: number) {
    this.click(FORMANTS[Math.min(3, layer)].f1, 0.08)
  }
  /** Top stop at speed. */
  clack(layer: number) {
    this.noise({ dur: 0.02, gain: 0.18, type: 'lowpass', freq: 3000 })
    this.tone(FORMANTS[Math.min(3, layer)].f1, 0.035, 0.06)
  }
  /** The pin leaves the box: two clicks 45 ms apart, then a thump. */
  box(layer: number) {
    const f = FORMANTS[Math.min(3, layer)].f1
    this.click(f, 0.16)
    this.click(f * 0.8, 0.13, 0.045)
    this.tone(140, 0.08, 0.1, 0.05)
  }
  /** The halves spring apart: a nylon swish (puffer, vest) or a soft puff (fleece, knit). */
  swish(layer: number) {
    if (layer === 0 || layer === 2) this.noise({ dur: 0.22, gain: 0.1, type: 'bandpass', freq: 1200, freqEnd: 3500, q: 1.2 })
    else this.noise({ dur: 0.2, gain: 0.06, type: 'lowpass', freq: 900 })
  }
  /** An outer layer swings back and its pin seats in the box. */
  engage(layer: number) {
    this.click(FORMANTS[Math.min(3, layer)].f1, 0.12)
    this.tone(180, 0.06, 0.08)
  }
  /** The snag: a soft thud. */
  thud() {
    this.tone(90, 0.07, 0.12)
    this.noise({ dur: 0.02, gain: 0.08, type: 'lowpass', freq: 600 })
  }
  /** The creak while pulling on a snag, 0..1. */
  creak(k: number) {
    if (!this.ok || !this.creakG) return
    const t = this.ctx!.currentTime
    this.creakF!.frequency.setTargetAtTime(500 + 400 * k, t, 0.03)
    this.creakG.gain.setTargetAtTime(0.06 * k, t, 0.03)
  }
  release() {
    this.creak(0)
    this.click(2600, 0.14)
    this.click(1800, 0.08, 0.02)
  }
  /** A heat pack's corner: a crinkle (five random gates through a 6 kHz highpass). */
  crinkle() {
    for (let i = 0; i < 5; i++) this.noise({ dur: 0.012, gain: 0.04, type: 'highpass', freq: 6000, delay: Math.random() * 0.05 })
  }
}

export const sfx = new Sfx()
