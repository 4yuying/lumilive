import assert from 'node:assert/strict'
import test from 'node:test'
import { BeatDetector } from '../src/tempo.ts'

// Reuse one buffer like AnalyserNode and vary frame intervals independently
// of the beat. A repeatable noise floor makes regressions reproducible.
function feed(detector, start, duration, pulse, rate = 48000, fps = 45) {
  const bins = new Uint8Array(1024)
  const results = []
  let seed = 42
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let t = 0; t < duration; t += 1 / (fps + random() * (fps / 3))) {
    const level = pulse(t)
    for (let i = 0; i < bins.length; i++) {
      bins[i] = level === null ? 0 : 35 + random() * 9 + level * (i < 9 ? 150 : 48)
    }
    const bpm = detector.sample(start + t, bins, rate)
    results.push({ t, bpm, beatTime: detector.beatTime, accent: detector.accent })
  }
  return results
}

const rhythm =
  (bpm, offset = 0.1) =>
  (t) =>
    Math.exp(-((t + offset) % (60 / bpm)) / 0.08)

function checkGrid(results, start, bpm, offset, tolerance) {
  const period = 60 / bpm
  for (const frame of results) {
    assert.equal(frame.beatTime === null, frame.bpm === null)
    if (frame.t < 6) continue
    assert.ok(Math.abs(frame.bpm - bpm) <= 1)
    assert.ok(Math.abs(frame.beatTime - start - frame.t) <= 30 / frame.bpm + 1e-8)
    const elapsed = frame.beatTime - start + offset
    assert.ok(Math.abs(elapsed - Math.round(elapsed / period) * period) < tolerance)
  }
}

test('tracks the nearest beat on a shifted grid at normal and low frame rates', () => {
  for (const fps of [45, 14]) {
    const start = 32.875
    const frames = feed(new BeatDetector(145), start, 8, rhythm(120, 0.237), 48000, fps)
    checkGrid(frames, start, 120, 0.237, fps === 45 ? 0.015 : 0.035)
    assert.ok(frames.some((r) => r.beatTime !== null && r.beatTime < start + r.t - 0.2))
    assert.ok(frames.some((r) => r.beatTime > start + r.t + 0.2))
  }
})

test('matches steady beats without being locked to the hint or its octave', () => {
  for (const tempo of [70, 83, 90, 120, 134, 140, 160, 180, 200]) {
    const results = feed(new BeatDetector(135), 100, 8, rhythm(tempo), 44100)
    assert.ok(results.filter((r) => r.t < 4).every((r) => r.bpm === null))
    assert.ok(
      results.filter((r) => r.t > 6).every((r) => Math.abs(r.bpm - tempo) <= 1),
      String(tempo),
    )
  }
})

test('adapts after a tempo change and releases on silence', () => {
  for (const tempo of [140, 160]) {
    const detector = new BeatDetector(134)
    assert.ok(Math.abs(feed(detector, 0, 8, rhythm(90)).at(-1).bpm - 90) <= 1)
    const faster = feed(detector, 8, 8, rhythm(tempo))
    checkGrid(faster, 8, tempo, 0.1, 0.025)
    const quiet = feed(detector, 16, 2, () => null).at(-1)
    assert.equal(quiet.bpm, null)
    assert.equal(quiet.beatTime, null)
    assert.equal(quiet.accent, 0)
  }
})

test('silence, steady noise and isolated irregular sounds have no tempo', () => {
  const times = [0.4, 0.63, 1.23, 2.5, 3.12, 3.94, 4.13, 5.98, 6.25, 7.3, 8.02]
  const irregular = (t) => +times.some((time) => Math.abs(time - t) < 0.02)
  for (const pulse of [() => null, () => 0, irregular]) {
    const results = feed(new BeatDetector(134), 0, 10, pulse)
    assert.ok(results.every((r) => r.bpm === null && r.beatTime === null))
    if (pulse !== irregular) assert.ok(results.every((r) => r.accent === 0))
  }
})

test('bass accents reflect hit strength and decay in audio time, ignoring cymbals', () => {
  const tails = []
  for (const fps of [10, 60]) {
    const detector = new BeatDetector(120)
    const bins = new Uint8Array(1024)
    const sample = (time, bass, treble = 0) => {
      bins.fill(treble).fill(bass, 1, 10)
      detector.sample(time, bins, 48000)
      return detector.accent
    }
    assert.equal(sample(0, 0), 0)
    assert.equal(sample(0.1, 0, 160), 0)
    const weak = sample(0.2, 48)
    assert.ok(weak > 0 && weak < 0.6)
    sample(0.4, 0)
    const strong = sample(0.6, 200)
    assert.ok(strong > weak && strong <= 1)
    assert.equal(sample(0.6, 0), strong)
    for (let i = 1; i <= fps / 5; i++) sample(0.6 + i / fps, 0)
    assert.ok(detector.accent > 0 && detector.accent < strong / 3)
    tails.push(detector.accent)
  }
  assert.ok(Math.abs(tails[0] - tails[1]) < 1e-8)
})

test('clock jumps and explicit resets clear both the locked phase and the current accent', () => {
  const detector = new BeatDetector(120)
  for (const time of [12, 2, null]) {
    feed(detector, 0, 8, rhythm(120))
    assert.ok(detector.beatTime !== null && detector.accent > 0)
    if (time === null) detector.reset()
    else assert.equal(detector.sample(time, new Uint8Array(1024), 48000), null)
    assert.equal(detector.beatTime, null)
    assert.equal(detector.accent, 0)
  }
})

test('locks to bass beats with offbeat cymbals and resets after a suspended clock', () => {
  const detector = new BeatDetector(180)
  const bins = new Uint8Array(1024)
  let bpm
  for (let i = 0; i < 500; i++) {
    const time = i / 60
    const beat = (time * 90) / 60
    bins.fill(80 + 35 * Math.exp(-((beat + 0.5) % 1) / 0.1))
    bins.fill(110 + 100 * Math.exp(-(beat % 1) / 0.16), 1, 9)
    bpm = detector.sample(time, bins, 48000)
  }
  assert.ok(Math.abs(bpm - 90) <= 1)
  assert.equal(detector.sample(10, bins, 48000), null)
})
