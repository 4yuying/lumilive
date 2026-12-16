import type { Reading } from './light-sensor'
import { detectedWash, type Wash } from './cues.ts'

// Sixteen venue presets. Four 4-bit selections are enough for the whole rig.
// A track has no frames, pixel coordinates, audio, author or account data.
const palette = [
  0x34335f, 0x4648fa, 0x518fff, 0x42d6ff, 0x28f3d2, 0x50ee7c, 0xd9ef57, 0xffcf68, 0xff862f, 0xfa293e,
  0xf44285, 0xfa7bc5, 0xd334f0, 0x9138ff, 0xb396ff, 0xf6f7ff,
].map((value): Reading => {
  const r = value >> 16,
    g = (value >> 8) & 255,
    b = value & 255
  const peak = Math.max(r, g, b)
  return { r: r / peak, g: g / peak, b: b / peak, strength: Math.sqrt(peak / 255) }
})

function preset(light: Reading) {
  let best = 0,
    min = Infinity
  for (let i = 0; i < palette.length; i++) {
    const target = palette[i]
    const distance =
      (target.r - light.r) ** 2 +
      (target.g - light.g) ** 2 +
      (target.b - light.b) ** 2 +
      1.45 * (target.strength - light.strength) ** 2
    if (distance < min) {
      min = distance
      best = i
    }
  }
  return best
}

const step = 2
const limit = 43200 // 24 hours of two-second slots
const maxLength = 3072
type Cue = { start: number; end: number; code: number }
function read(value: string): Cue[] {
  if (!value || value.length > maxLength) return []
  const cues: Cue[] = []
  let last = 0
  for (const run of value.split('-')) {
    if (!/^[0-9a-z]{1,3}\.[0-9a-z]{1,3}\.[0-9a-z]{1,4}$/.test(run)) return []
    const [start, count, code] = run.split('.').map((s) => parseInt(s, 36))
    const end = start + count
    if (!count || start < last || end > limit || code > 65535) return []
    cues.push({ start, end, code })
    last = end
  }
  return cues
}
export const validLightTrack = (value: string | null) => (value && read(value).length ? value : undefined)

export class LightDraft {
  private colors = new Map<number, number>()
  get seconds() {
    return this.colors.size * step
  }

  // Take one decision per interval while actually playing. A seek leaves
  // the skipped intervals empty, so they can still use normal show cues.
  sample(time: number, zones: Reading[]) {
    const slot = Math.floor(time / step)
    if (!Number.isFinite(slot) || slot < 0 || slot >= limit || zones.length !== 4 || this.colors.has(slot))
      return false
    this.colors.set(
      slot,
      zones.reduce((code, zone) => (code << 4) | preset(zone), 0),
    )
    return true
  }

  encode(previous?: string) {
    // Saving a second pass should replace only the newly sampled times.
    // Don't copy saved slots into the draft counter or a failed save.
    const colors = new Map(this.colors)
    if (previous) {
      for (const { start, end, code } of read(previous)) {
        for (let i = start; i < end; i++) if (!colors.has(i)) colors.set(i, code)
      }
    }
    const slots = [...colors.keys()].sort((a, b) => a - b)
    if (!slots.length) return
    // For very long sets, reduce the cue rate instead of making a huge
    // link. Never extend a lighting cue across an unwatched gap.
    for (let width = 1; width < limit * 2; width *= 2) {
      const runs: Cue[] = []
      const totals = new Map<number, number>()
      for (let i = 0; i < slots.length;) {
        const start = slots[i]
        let end = start,
          code = 0,
          peak = 0
        totals.clear()
        // Keep the dominant palette in a long interval. Sampling only
        // its first beat would repeatedly catch the same short flash.
        while (i < slots.length && slots[i] === end && end < start + width) {
          const color = colors.get(end)!
          const count = (totals.get(color) ?? 0) + 1
          totals.set(color, count)
          if (count > peak) {
            peak = count
            code = color
          }
          end++
          i++
        }
        const last = runs.at(-1)
        if (last && last.end === start && last.code === code) last.end = end
        else runs.push({ start, end, code })
      }
      const value = runs
        .map(({ start, end, code }) => [start, end - start, code].map((n) => n.toString(36)).join('.'))
        .join('-')
      if (value.length <= maxLength) return value
    }
  }
}

export class TrackLights {
  private cues: Cue[] = []
  private key?: string
  private last = -1
  private light?: Wash

  at(key: string | undefined, seconds: number) {
    if (!key || !Number.isFinite(seconds)) return
    if (this.key !== key) {
      this.key = key
      this.cues = read(key)
      this.last = -1
    }
    const slot = Math.floor(seconds / step)
    if (slot < 0) return
    if (this.last === slot) return this.light
    this.last = slot
    const cue = this.cues.find((c) => c.start <= slot && slot < c.end)
    if (!cue) {
      this.light = undefined
      return
    }
    const zones = [12, 8, 4, 0].map((shift) => palette[(cue.code >> shift) & 15])
    const mean = (channel: keyof Reading) => zones.reduce((sum, z) => sum + z[channel], 0) / 4
    this.light = detectedWash({ r: mean('r'), g: mean('g'), b: mean('b'), strength: mean('strength'), zones })
    return this.light
  }
}
