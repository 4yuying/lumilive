type Onset = { time: number; strength: number }

// Use audio timestamps, not frame counts. One frame may represent several FFT hops.
export class BeatDetector {
  private hint: number
  private previous = new Uint8Array(0)
  private lastTime = -Infinity
  private start = 0
  private nextCheck = 0
  private floor = 0
  private variance = 0
  private onsets: Onset[] = []
  private candidate = 0
  private bpm: number | null = null
  private anchor = 0
  private pulse = 0

  constructor(hintBpm: number) {
    this.hint = hintBpm
  }

  // Advance the fitted grid between tempo checks, including across dropped frames.
  get beatTime(): number | null {
    if (this.bpm === null) return null
    const period = 60 / this.bpm
    return this.anchor + Math.round((this.lastTime - this.anchor) / period) * period
  }

  get accent(): number {
    return this.pulse
  }

  reset() {
    this.lastTime = -Infinity
    this.onsets.length = 0
    this.floor = this.variance = this.candidate = 0
    this.anchor = this.pulse = 0
    this.bpm = null
  }

  sample(seconds: number, spectrum: Uint8Array, sampleRate: number): number | null {
    const dt = seconds - this.lastTime
    if (dt === 0) return this.bpm
    if (dt < 0 || dt > 0.4 || this.previous.length !== spectrum.length) {
      this.reset()
      this.previous = spectrum.slice()
      this.lastTime = this.start = seconds
      this.nextCheck = seconds + 4
      return null
    }
    this.lastTime = seconds

    // Positive spectral flux. Favor kicks while keeping a response to claps
    // and snares. The spectrum is reused by Web Audio, so retain a copy.
    const binsPerHz = (spectrum.length * 2) / sampleRate
    const low = Math.round(200 * binsPerHz)
    const high = Math.min(spectrum.length, Math.round(7000 * binsPerHz))
    let bass = 0,
      treble = 0
    for (let i = 1; i < high; i++) {
      const rise = Math.max(0, spectrum[i] - this.previous[i])
      if (i <= low) bass += rise
      else treble += rise
    }
    this.previous.set(spectrum)
    const bassRise = bass / Math.max(1, low)
    const flux = bassRise + (0.6 * treble) / Math.max(1, high - low - 1)
    const excess = flux - this.floor
    const threshold = Math.max(3, this.floor * 0.65 + Math.sqrt(this.variance) * 1.15)

    // A cymbal can raise the tempo threshold enough to mask a quieter kick.
    // Gate accents against the noise floor and release them in audio time.
    const attack = (bassRise - Math.max(8, this.floor * 1.65)) / 112
    this.pulse = Math.max(this.pulse * Math.exp(-dt / 0.115), Math.min(1, attack))
    if (this.pulse < 0.001) this.pulse = 0

    const alpha = 1 - Math.exp(-dt / 0.75)
    this.floor += alpha * excess
    this.variance += alpha * (excess * excess - this.variance)

    while (this.onsets.length && this.onsets[0].time < seconds - 5.6) this.onsets.shift()
    const last = this.onsets.at(-1)
    if (excess > threshold) {
      // The attack fell between the two spectra. Center that interval to avoid
      // shifting the beat grid late by half a frame on average.
      const hit = { time: seconds - dt / 2, strength: Math.sqrt(excess) }
      if (!last || hit.time - last.time > 0.13) this.onsets.push(hit)
      else if (hit.strength > last.strength) this.onsets[this.onsets.length - 1] = hit
    }
    if (seconds < this.nextCheck) return this.bpm
    this.nextCheck = seconds + 0.24
    const estimate = this.estimate(seconds)
    // Require agreement across two checks before switching tempo.
    if (!estimate || Math.abs(estimate.bpm - this.candidate) > 3) this.bpm = null
    else {
      if (!this.bpm || Math.abs(this.bpm - estimate.bpm) > 1) this.bpm = estimate.bpm
      this.anchor = estimate.time
    }
    this.candidate = estimate?.bpm ?? 0
    return this.bpm
  }

  private estimate(now: number) {
    // Quiet offbeat cymbals between strong kicks can imply double speed.
    // Use an upper quartile reference so one loud transient cannot set the gate.
    if (this.onsets.length < 5) return null
    const loudness = this.onsets.map((hit) => hit.strength).sort((a, b) => b - a)
    const gate = loudness[Math.floor(loudness.length / 4)] * 0.55
    const hits = this.onsets.filter((hit) => hit.strength >= gate)
    const last = hits.at(-1)
    if (!last || now - last.time > 1 || hits.length < 5 || last.time - hits[0].time < 3) return null
    const total = hits.reduce((sum, hit) => sum + hit.strength, 0)
    const duration = Math.min(5.6, now - this.start)
    let best: { bpm: number; time: number } | null = null
    let bestScore = 0.56

    for (let bpm = 70; bpm <= 200; bpm++) {
      const period = 60 / bpm
      // Circular mean gives the phase of the beat grid without assuming
      // that the first loud sound lands on a beat.
      let x = 0,
        y = 0
      for (const hit of hits) {
        const angle = (hit.time - now) * ((2 * Math.PI) / period)
        x += Math.cos(angle) * hit.strength
        y += Math.sin(angle) * hit.strength
      }
      if (Math.hypot(x, y) < 0.35 * total) continue
      const phase = Math.atan2(y, x) / (2 * Math.PI)
      let aligned = 0,
        count = 0
      for (const hit of hits) {
        const beats = (hit.time - now) / period - phase
        const error = (beats - Math.round(beats)) * period
        const fit = Math.max(0, 1 - (error / 0.064) ** 2)
        aligned += fit * hit.strength
        count += fit
      }
      // Reject subdivisions with many empty beats, and arbitrary grids
      // matching only a few energetic sounds. The hint breaks close ties.
      const coverage = Math.min(1, (count * period) / duration)
      if (coverage < 0.6 || aligned < total * 0.5 || count < 4) continue
      const closeness = Math.abs(bpm - (this.bpm ?? this.hint))
      const score = (aligned / total) * Math.sqrt(coverage) + 0.025 / (1 + closeness)
      if (score > bestScore) {
        bestScore = score
        best = { bpm, time: now + phase * period }
      }
    }
    return best
  }
}
