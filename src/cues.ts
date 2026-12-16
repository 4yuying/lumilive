import type { Song, StagePlayer } from './player'
import type { Cheer } from './room'
import type { Reading } from './light-sensor'
import { MathUtils, Matrix3, Vector2, Vector3, Vector4 } from 'three'
import { stickColors } from './penlight-colors.ts'

export type Mood = 'auto' | 'violet' | 'ice' | 'pink' | 'red' | 'gold' | 'white'

// The stage and virtual audience share a grade in display colour space.
// Guest penlights and the embedded video retain their own colours.
const neutral = new Matrix3()
const blue = new Matrix3().set(0.97, -0.03, -0.01, -0.01, 0.97, -0.01, -0.01, -0.02, 0.99)
const intro = new Matrix3().set(0.83, -0.08, -0.03, -0.02, 0.78, -0.04, -0.04, -0.09, 0.87)
const white = new Matrix3().set(0.21, 0.57, 0.1, 0.17, 0.62, 0.09, 0.18, 0.57, 0.15)
const moonlight = new Matrix3().set(0.47, 0.25, 0.16, 0.11, 0.62, 0.21, 0.04, 0.15, 0.85)
const pink = new Matrix3().set(0.03, 0.14, 0.71, 0.64, 0.27, -0.05, 0.11, 0.64, 0.16)
const red = new Matrix3().set(0.04, 0.1, 0.88, 0.46, 0.28, -0.12, 0.23, 0.21, 0.03)
const violet = new Matrix3().set(0.68, 0.02, 0.32, 0.04, 0.66, 0.07, 0.02, 0.06, 0.94)
const ice = new Matrix3().set(0.94, 0, -0.04, 0.02, 0.59, 0.42, 0, 0.04, 0.98)
const gold = new Matrix3().set(0.08, 0.16, 0.85, 0.17, 0.31, 0.33, 0.34, 0.05, -0.06)
const mint = new Matrix3().set(0.48, 0.1, -0.09, 0.04, 0.46, 0.55, 0.06, 0.37, 0.53)
const candy = new Matrix3().set(0.32, 0.18, 0.53, 0.17, 0.51, 0.1, 0.12, 0.35, 0.55)
const magenta = new Matrix3().set(0.4, 0.22, 0.48, 0.42, 0.15, -0.08, 0.1, 0.3, 0.55)
const cobalt = new Matrix3().set(0.64, -0.11, -0.07, 0.06, 0.92, -0.2, 0, 0, 1)
const neon = new Matrix3().set(1.5, -0.65, -0.12, -0.55, 1, 0.39, 0.24, 0.21, 0.55)
// Red and violet banks light the hall from opposite sides. The set itself
// retains its white decks and dark panels, independent of this light wash.
const rose = new Matrix3().set(0.43, 0.53, 0.07, 0.37, 0.56, -0.13, 0.76, -0.46, 0.62)
const roseSet = { spill: '#a13b79', grade: rose }

export type Wash = { spill: string; grade: Matrix3; zones?: Vector4[] }
function softLight({ r, g, b, strength }: Reading) {
  const level = 0.48 + 0.58 * strength
  return new Vector4((0.075 + 0.86 * r) * level, (0.075 + 0.86 * g) * level, (0.075 + 0.86 * b) * level, 1)
}
export function detectedWash(reading: Reading & { zones?: Reading[] }): Wash {
  const { r, g, b, strength } = reading
  // Re-light the blue-violet lamps from their luminance so red and green
  // scenes still have a bright source. Keep a little of each original hue.
  const { x, y, z } = softLight(reading)
  const grade = new Matrix3().set(
    0.09 + 0.16 * x,
    0.26 * x,
    0.58 * x,
    0.16 * y,
    0.09 + 0.26 * y,
    0.58 * y,
    0.16 * z,
    0.26 * z,
    0.09 + 0.58 * z,
  )
  const spill =
    '#' +
    [r, g, b]
      .map((c) =>
        Math.round(c * strength * 160)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  return { spill, grade, zones: reading.zones?.map(softLight) }
}

type Cue = { start: number; spill: string; grade: Matrix3 }

// One entry controls both the glow at the screen edge and the 3D lights.
// Precompute each level once, never mutate the shared palette at runtime.
function sequence(rows: [number, string, Matrix3, number?][]): Cue[] {
  return rows.map(([start, spill, grade, level = 1]) => ({
    start,
    spill,
    grade: level === 1 ? grade : grade.clone().multiplyScalar(level),
  }))
}
const studio = { spill: '#726abd', grade: neutral }
const manual = {
  violet: { spill: '#472a98', grade: violet },
  ice: { spill: '#106fac', grade: ice },
  pink: { spill: '#933362', grade: pink },
  red: { spill: '#6d0b17', grade: red },
  gold: { spill: '#8a4911', grade: gold },
  white: { spill: '#787894', grade: white },
}
const waiting = {
  studio,
  red: { spill: '#130205', grade: red },
  blue: { spill: '#000000', grade: blue },
}

// Local times from each song's first frame. Screen sensing takes precedence.
const programs = {
  // Weekend 10.0 fallback for devices without tab lighting.
  absoluteZero: sequence([
    [0, '#600008', red, 0.8],
    [10, '#310013', red, 0.68],
    [26, '#580506', red],
    [62, '#3c0a12', red, 0.77],
    [69, '#80747e', white, 0.95],
    [76, '#650708', red, 1.06],
    [103, '#683639', pink, 0.8],
    [121, '#64020a', red],
    [143, '#720912', red, 1.1],
    [176, '#250312', red, 0.65],
    [185, '#06072a', intro, 0.74],
  ]),
  ultima: sequence([
    [0, '#080883', cobalt, 0.92],
    [14, '#182e46', ice, 0.8],
    [41, '#283554', moonlight, 0.82],
    [64, '#171839', violet, 0.73],
    [93, '#455068', moonlight],
    [116, '#a8a5b0', white, 1.12],
    [131, '#706885', moonlight, 0.94],
    [164, '#515363', white, 0.85],
    [210, '#93969b', white, 1.1],
    [239, '#34324a', moonlight, 0.73],
    [255, '#18112a', violet, 0.6],
    [268, '#1e1d63', violet, 0.9],
  ]),
  reunion: sequence([
    [0, '#2b2865', violet],
    [15, '#143575', ice, 0.93],
    [49, '#81471f', gold, 1.12],
    [76, '#436495', ice, 1.04],
    [87, '#8e97a7', white],
    [113, '#2a74b8', ice, 1.04],
    [155, '#15397e', ice, 0.89],
    [193, '#354687', moonlight, 0.92],
    [219, '#8a3b12', gold, 1.12],
    [249, '#090d52', cobalt, 0.8],
  ]),
  angelTen: sequence([
    [0, '#090bcb', cobalt],
    [27, '#060772', blue, 0.9],
    [46, '#1719bf', cobalt, 1.08],
    [77, '#930643', magenta],
    [89, '#920617', red],
    [103, '#40114b', magenta, 0.9],
    [120, '#050866', cobalt, 0.76],
    [151, '#0c1174', blue],
    [175, '#1e0313', red, 0.64],
  ]),
  hypeTen: sequence([
    [0, '#7d0018', red],
    [16, '#680e5a', magenta],
    [41, '#6f1653', magenta],
    [55, '#800528', red, 0.93],
    [68, '#21665f', mint],
    [78, '#1c2859', neon, 0.9],
    [101, '#125462', mint],
    [132, '#69338e', magenta],
    [147, '#320c42', magenta, 0.69],
    [162, '#840511', red, 1.04],
    [173, '#1a1b3e', intro, 0.65],
    [176, '#746d9b', candy, 0.97],
  ]),
  // The standalone Princess Viral and the 12.0 encore share a cue sheet.
  blue: sequence([
    [0, '#101137', intro, 0.86],
    [5, '#12163f', blue, 0.9],
    [7.5, '#4f4b6a', moonlight],
    [10, '#020214', intro, 0.64],
    [14, '#080fa4', cobalt],
    [24, '#040866', blue, 0.91],
    [29, '#474976', moonlight],
    [34, '#050985', cobalt, 0.97],
    [46, '#050750', blue, 0.83],
    [51, '#101573', blue],
    [61, '#090d39', intro, 0.92],
    [72, '#111798', cobalt],
    [84, '#26286c', violet],
    [93, '#090d77', blue, 0.93],
    [110, '#323853', moonlight, 0.89],
    [118, '#0e1183', cobalt, 0.97],
    [139, '#06082b', intro, 0.78],
    [151, '#172499', blue],
    [167, '#0e1033', violet, 0.8],
    [181, '#070935', intro, 0.9],
    [195, '#35356e', moonlight, 0.9],
    [204, '#121597', cobalt],
    [228, '#111355', blue, 0.86],
    [238, '#04041d', intro, 0.72],
    [244, '#000000', intro, 0.47],
  ]),
  red: sequence([
    [0, '#00000b', intro, 0.57],
    [2.6, '#8c8b8d', white, 0.96],
    [6, '#605f5e', white, 0.84],
    [13, '#bbb8b2', white, 1.1],
    [17.6, '#2d0a1c', pink, 0.75],
    [22, '#490626', pink, 0.96],
    [33, '#632341', candy, 0.95],
    [36, '#3b001c', pink, 0.8],
    [47.7, '#b2aeba', white, 1.07],
    [49.7, '#51020c', red],
    [60, '#30000c', red, 0.86],
    [77, '#130211', red, 0.6],
    [83, '#4b0809', red, 0.98],
    [95, '#07030a', red, 0.5],
    [106, '#540411', red, 1.04],
    [123, '#24010c', red, 0.73],
    [137, '#430008', red, 0.96],
    [146, '#050104', red, 0.46],
    [150, '#0a0826', intro, 0.65],
  ]),
  nono: sequence([
    [0, '#8278a4', candy, 1.05],
    [8, '#20121d', white, 0.72],
    [15, '#544250', candy, 0.93],
    [33, '#9a94b7', candy, 1.08],
    [49, '#858cb1', moonlight, 1.05],
    [64, '#472735', pink, 0.8],
    [69, '#b474af', candy, 1.12],
    [85, '#9974ab', candy],
    [98, '#301523', pink, 0.7],
    [102, '#1c4836', mint, 0.85],
    [115, '#63969e', ice, 0.95],
    [127, '#492433', candy, 0.84],
    [139, '#8789a4', moonlight],
    [152, '#b1a49c', white, 1.08],
    [160, '#102c31', mint, 0.83],
    [168, '#8978b4', candy, 1.07],
    [184, '#614557', candy, 0.91],
    [195, '#8391a3', moonlight, 1.08],
    [206, '#243441', white, 0.78],
  ]),
  talk: sequence([
    [0, '#243441', moonlight, 0.77],
    [46, '#070a44', intro, 0.67],
    [48, '#0404a8', cobalt, 0.94],
  ]),
  angel: sequence([
    [0, '#0806b4', cobalt],
    [12, '#080945', blue, 0.85],
    [22, '#0c0dae', cobalt, 1.04],
    [37, '#1b1d88', blue],
    [47, '#090abd', cobalt],
    [55, '#9b9996', white, 1.13],
    [59, '#1d1f57', moonlight, 0.88],
    [67, '#0806a5', cobalt],
    [76, '#430008', red],
    [82, '#46142b', pink, 0.97],
    [87, '#94070a', red, 1.08],
    [94, '#171b53', moonlight, 0.9],
    [103, '#393a89', blue],
    [111, '#050895', cobalt],
    [128, '#060733', intro, 0.92],
    [136, '#1916ac', cobalt, 0.98],
    [149, '#0d0a6d', blue, 0.86],
    [159, '#0304b9', cobalt, 1.06],
    [169, '#3c3b99', violet],
    [175, '#102839', neon, 0.77],
  ]),
  hype: sequence([
    [0, '#17253a', neon, 0.85],
    [10, '#284661', neon],
    [17, '#382051', violet],
    [24, '#571774', magenta],
    [36, '#261962', violet, 0.9],
    [47, '#683584', neon],
    [52, '#8e2b91', magenta, 1.08],
    [62, '#216158', mint, 1.06],
    [70, '#150922', violet, 0.65],
    [76, '#30205e', neon],
    [90, '#530979', magenta],
    [103, '#203765', neon, 0.96],
    [115, '#15616c', mint],
    [133, '#733879', candy],
    [145, '#681270', magenta],
    [159, '#0b4b50', neon],
    [171, '#063236', mint, 0.77],
    [177, '#080922', intro, 0.6],
  ]),
}

type Program = keyof typeof programs | 'studio'
function cueAt(program: Program, time: number | null, mood: Mood = 'auto') {
  if (mood !== 'auto') return manual[mood]
  if (program === 'studio') return studio
  if (time === null && (program === 'red' || program === 'blue')) return waiting[program]
  const cues = programs[program]
  for (let i = cues.length - 1; i > 0; i--) {
    if (cues[i].start <= (time ?? 0)) return cues[i]
  }
  return cues[0]
}
export function rigColor(program: Program, time: number | null, mood: Mood = 'auto') {
  return cueAt(program, time, mood).grade
}

// One clock for the room, independent of video seeks and network jitter.
// Mutate the same vectors so the lighting batches can share their uniforms.
export class ShowLights {
  spill = ''
  rose = false
  sensing = false
  readonly cue = new Vector4()
  readonly grade = new Matrix3()
  readonly zones = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  // RGB in display space. W = 0 follows the rig, 1 fixes one colour,
  // and 2 preserves the blue/violet mix across all seating levels.
  readonly sticks = new Vector4(0, 0, 0, 0)
  // x eases into coordinated swings, y follows individual kick accents.
  readonly sync = new Vector2()
  // Wave travel time, rose wash and clap lift. Shared by all crowd passes.
  readonly reactions = new Vector3(3, 0, 0)
  // Raised hands and palm contact. A tap must finish even with playback paused.
  readonly handClap = new Vector2()
  clapAge = Infinity
  private song?: Song
  get stickColor() {
    return this.song?.sticks
  }
  private cheer = 0
  private response = 0
  private lastBeat = 0
  private houseBeat = 0
  private live = 0
  private clock = 0
  calm = 1
  applause = 0
  private applauseAge = Infinity
  applaud() {
    this.applauseAge = 0
  }
  burstAge = Infinity
  lean = 0
  lift = 0

  react(kind: Cheer) {
    this.cheer = 1
    if (kind === 'star' && this.burstAge > 1.6) this.burstAge = 0
    if (kind === 'wave' && this.reactions.x > 1.05) this.reactions.x = 0
    if (kind === 'heart' && this.reactions.y === 0) this.reactions.y = 1
    if (kind === 'clap') {
      this.reactions.z = 1
      // Even with several fans tapping together, let the palms open again.
      if (this.clapAge >= 0.4) this.clapAge = 0.11 * this.handClap.x
    }
  }

  update(
    player: StagePlayer,
    beat: number,
    dt: number,
    playing: boolean,
    settings: {
      reduced: boolean
      blend: boolean
      level: number
      parallax: boolean
      quiet: boolean
      mood?: Mood
      screenLight?: Wash
      rhythm?: { fraction: number | null; accent: number }
    },
  ) {
    const { reduced, blend, level, parallax, quiet } = settings
    const { song } = player
    // Wait for actual playback before releasing the applause. Pausing
    // during the fade must not turn it back on.
    if (playing || this.applauseAge > 0) this.applauseAge += dt
    const clap = !reduced && this.applauseAge < 1.35
    this.applause += (Number(clap) - this.applause) * (1 - Math.exp(-dt * (clap ? 12 : 6)))
    if (reduced || (!clap && this.applause < 0.002)) {
      this.applause = 0
      this.applauseAge = Infinity
    }
    const changed = this.song !== song
    if (changed || reduced) {
      this.handClap.set(0, 0)
      this.clapAge = Infinity
    } else if (this.clapAge < 0.9) {
      // Lift first, make contact, then separate before lowering. Each beat
      // of a hold reuses the same raised arms, without another wind-up.
      this.clapAge += dt
      const close = this.clapAge > 0.1 && this.clapAge < 0.26
      const raised = 1 - MathUtils.smoothstep(this.clapAge, 0.64, 0.9)
      this.handClap.x = Math.min(raised, this.handClap.x + dt * 6.5)
      this.handClap.y = MathUtils.clamp(this.handClap.y + dt * (close ? 12 : -6), 0, 1)
    }
    if (changed) {
      this.song = song
      const rgb = parseInt(song.sticks?.slice(1) ?? '0', 16)
      this.sticks.set(
        (rgb >> 16) / 255,
        ((rgb >> 8) & 255) / 255,
        (rgb & 255) / 255,
        !song.sticks ? 0 : song.sticks === stickColors.藍紫 ? 2 : 1,
      )
      this.burstAge = Infinity
      this.reactions.set(3, 0, 0)
      this.response = this.cheer = 0
      this.sync.set(0, 0)
    }
    const auto = !settings.mood || settings.mood === 'auto'
    const sensed = auto && blend ? settings.screenLight : undefined
    this.sensing = !!sensed
    this.rose = song.theme === 'rose' && auto && blend
    const lighting = !blend
      ? waiting[song.show]
      : (sensed ??
        (this.rose
          ? roseSet
          : auto && song.scene && song.scene !== 'auto'
            ? waiting[song.show]
            : cueAt(player.chapter?.program ?? song.show, player.lightingTime, settings.mood)))
    this.spill = lighting.spill
    const target = blend ? lighting.grade : neutral
    const k = changed || reduced ? 1 : 1 - Math.exp(-dt * 6)
    if (changed || reduced) this.grade.copy(target)
    else {
      for (let i = 0; i < 9; i++) this.grade.elements[i] += k * (target.elements[i] - this.grade.elements[i])
    }

    for (let i = 0; i < this.zones.length; i++) {
      const current = this.zones[i]
      const goal = sensed?.zones?.[i]
      if (!goal) current.w = 0
      else if (changed || current.w === 0) current.copy(goal)
      else current.lerp(goal, k)
    }

    this.live += ((playing ? 1 : 0) - this.live) * (1 - Math.exp(-dt * 3))
    this.calm += ((quiet ? 1 : 0) - this.calm) * k
    this.cheer = Math.max(0, this.cheer - dt * 1.14)
    this.response += (this.cheer - this.response) * (1 - Math.exp(-dt * 9))
    this.clock += dt * (0.54 + 0.46 * this.live) * (1 - 0.48 * this.calm)
    // Half-time swaying in quiet mode. Integrate the tempo change instead
    // of jumping to a new phase in the middle of an arm movement.
    const step = (beat - this.lastBeat) * (1 - 0.5 * this.calm)
    this.houseBeat += step
    this.lastBeat = beat
    const beams = level * (1 - 0.32 * this.calm)
    if (reduced) {
      this.reactions.set(3, 0, 0)
      this.cue.set(0, 0, 0, beams)
      this.sync.set(0, 0)
      this.lean = this.lift = 0
      this.burstAge = Infinity
      this.response = this.cheer = 0
      return
    }
    const fraction = settings.rhythm?.fraction ?? null
    this.sync.x += (Number(fraction !== null) - this.sync.x) * (1 - Math.exp(-dt * 3))
    const hit = settings.rhythm?.accent ?? 0
    this.sync.y += (hit - this.sync.y) * (1 - Math.exp(-dt * (hit > this.sync.y ? 35 : 12)))
    if (fraction !== null) {
      // Pull towards the nearest beat without reversing an arm mid-swing.
      const stride = quiet ? 0.5 : 1
      const offset = fraction - this.houseBeat / stride
      const pull = (offset - Math.round(offset)) * stride * k
      const limit = Math.abs(step) * 0.25
      this.houseBeat += Math.max(-limit, Math.min(limit, pull))
    }
    this.burstAge += dt
    this.reactions.x = Math.min(3, this.reactions.x + dt)
    this.reactions.y = Math.max(0, this.reactions.y - dt / 1.6)
    this.reactions.z = Math.max(0, this.reactions.z - dt * 4.2)
    const swell = (0.5 - 0.5 * Math.cos((this.houseBeat * Math.PI) / 8)) ** 3
    const energy =
      Math.min(1, this.response + 0.57 * swell * this.live + 0.58 * this.sync.y) * (1 - 0.34 * this.calm)
    this.cue.set(this.clock, this.houseBeat, energy, beams)
    // Small, eye-level weight shifts. No sensor permission, no motion of
    // the player plane, and no jumps when the YouTube clock skips.
    const arc = (this.houseBeat * Math.PI) / 8
    const amplitude = parallax ? (0.33 + 0.67 * this.live) * (1 - 0.34 * this.calm) : 0
    this.lean = amplitude * (0.031 * Math.sin(arc) + 0.009 * Math.sin(this.clock * 1.17))
    this.lift = amplitude * (0.011 * Math.sin(2 * arc - 0.31) + 0.005 * Math.cos(this.clock * 2.3))
  }
}
