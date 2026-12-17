import { Color, LinearSRGBColorSpace, Vector3, Vector4, type Matrix3 } from 'three'
import { stickColors } from './penlight-colors.ts'
import type { StagePlayer } from './player'
import type { Wash } from './cues'

// The same front crosses the floor, balcony and distant studio rows.
// Depth is measured from the stage, independently of the current camera.
export const penlightWave = /* glsl */ `
  uniform vec4 sticks;
  uniform vec4 previousSticks;
  uniform float waveProgress;
  vec3 paletteTint(vec4 palette, vec3 fallback, vec3 violet) {
    return palette.w < .5 ? fallback : palette.w > 1.5 ? violet : palette.rgb;
  }
  vec3 waveTint(vec3 fallback, vec3 violet, float depth) {
    vec3 target = paletteTint(sticks, fallback, violet);
    if (waveProgress >= 1.) return target;
    float t = smoothstep(0., .22, waveProgress - .78 * clamp(depth, 0., 1.));
    vec3 before = paletteTint(previousSticks, fallback, violet);
    // A soft crest also marks a new song when two colours are alike.
    return mix(before, target, t) * (1. + .58 * t * (1. - t));
  }
`

const presets = Object.values(stickColors).map((hex) => ({
  hex,
  rgb: new Vector3().setFromColor(new Color(hex).convertLinearToSRGB()),
}))

function personalTint(grade: Matrix3, sensed: boolean) {
  const color = new Color(stickColors.藍紫).convertLinearToSRGB().applyMatrix3(grade)
  if (!sensed) return '#' + color.getHexString(LinearSRGBColorSpace)
  // Keep sample values and zones on device. A member following a synced
  // wash shares only a choice from the same seven public swatches.
  const rgb = new Vector3().setFromColor(color)
  return presets.reduce((best, next) =>
    next.rgb.distanceToSquared(rgb) < best.rgb.distanceToSquared(rgb) ? next : best,
  ).hex
}

export class PenlightPalette {
  // Display RGB. W = 0 follows the rig, 1 fixes one colour, 2 keeps the
  // original blue/violet distribution at each seating level.
  readonly target = new Vector4(0, 0, 0, 0)
  readonly previous = new Vector4(0, 0, 0, 0)
  readonly progress = { value: 1 }
  private selection?: number
  private chapter?: StagePlayer['chapter']
  private fixed?: string
  private grade?: Matrix3
  private zones?: Vector4[]
  private automatic = stickColors.藍紫
  private pending = false
  private wave = 1
  private personal?: string
  private audience?: string
  private preview?: string
  onChange?: (color: string, preview: boolean) => void

  get manual() {
    return this.preview ?? this.personal ?? this.audience
  }

  get color() {
    return this.manual ?? this.automatic
  }

  selected(scope: 'personal' | 'all') {
    return scope === 'all' ? this.audience : this.personal
  }

  choose(color?: string, scope: 'personal' | 'all' = 'personal') {
    if (scope === 'all') this.audience = color
    this.personal = scope === 'personal' ? color : undefined
    this.preview = undefined
    this.showColor(false)
  }

  previewAll(color: string) {
    this.preview = color
    this.showColor(true)
  }

  finishPreview(commit: boolean) {
    // An automatic cue may have taken over while the pointer was down.
    if (!this.preview) return
    if (commit) return this.choose(this.preview, 'all')
    this.preview = undefined
    this.showColor(true)
  }

  private showColor(preview: boolean) {
    const override = this.preview ?? this.audience
    const color = override ?? this.fixed
    const rgb = parseInt(color?.slice(1) ?? '0', 16)
    this.target.set(
      (rgb >> 16) / 255,
      ((rgb >> 8) & 255) / 255,
      (rgb & 255) / 255,
      !color ? 0 : !override && color === stickColors.藍紫 ? 2 : 1,
    )
    // The automatic wave keeps its clock while the whole room previews
    // one colour. Cancelling can resume it at the right row.
    this.progress.value = override ? 1 : this.wave
    this.onChange?.(this.color, preview)
  }

  update(
    player: StagePlayer,
    grade: Matrix3,
    sensed: Wash | undefined,
    dt: number,
    playing: boolean,
    animate: boolean,
    applauding: boolean,
  ) {
    const { song, chapter, selection } = player
    const zones = sensed?.zones
    const entry = !this.grade || this.selection !== selection || this.chapter !== chapter
    const change = entry || this.fixed !== song.sticks
    if (change) {
      this.selection = selection
      this.chapter = chapter
      this.fixed = song.sticks
      this.previous.copy(this.target)
      this.pending = entry && !playing
      this.wave = animate ? 0 : 1
    }
    // Compare destinations, never the per-frame fades or the identity of
    // a sampled wash. A fixed song colour is independent of rig changes.
    const washChanged =
      !this.grade?.equals(grade) ||
      this.zones?.length !== zones?.length ||
      zones?.some((zone, i) => !zone.equals(this.zones![i]))
    if (change || (!this.fixed && washChanged) || (this.pending && playing)) {
      const color = this.fixed ?? personalTint(grade, !!sensed)
      if (change || this.manual || this.automatic !== color) {
        this.automatic = color
        this.choose(undefined, 'all')
      }
    }
    this.grade = grade
    this.zones = zones
    if (playing) this.pending = false
    if (!animate) this.wave = 1
    else if (!this.pending && !applauding) this.wave = Math.min(1, this.wave + dt / 2.4)
    if (!this.preview && !this.audience) this.progress.value = this.wave
  }
}
