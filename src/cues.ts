import type { Song, StagePlayer } from './player'
import type { Cheer } from './room'
import type { Reading } from './light-sensor'
import { MathUtils, Matrix3, Vector2, Vector3, Vector4 } from 'three'
import { lampGrade } from './spatial-light.ts'
import { debutLighting, type DebutBackdrop } from './debut-lights.ts'
import { PenlightPalette } from './penlight-wave.ts'
import { resolveProfile, type EffectMode, type Profile } from './show-profile.ts'

export type Mood = 'auto' | 'violet' | 'ice' | 'pink' | 'red' | 'gold' | 'white'

// Shared by the light cues and the particle shaders, in wall-clock seconds.
export const sparkDuration = 2.6
export const confettiLife = 12
// The rig comes back on this beat of a reveal, and the stage jets fire with it.
const revealHit = 0.72
// Each cheer warms the room. Taps closer together than this count for less,
// so one viewer holding a button needs 30 to 40 seconds to fill the room.
const cheerHeat: Record<Cheer, number> = { wave: 0.08, clap: 0.06, heart: 0.07, star: 0.1 }
const cheerWindow = 1
const climaxRest = 45

// Sixteen claps at 80 BPM, then bring the rig up and let it settle back
// into the idle wash. One clock drives the palms, lettering and stage.
export function encoreAt(seconds: number, reduced: boolean) {
  if (seconds >= 17) return
  if (reduced) return { pulse: 1, hands: 0, level: 1 }
  const rise = MathUtils.smoothstep(seconds, 11.5, 14)
  const settle = MathUtils.smoothstep(seconds, 15, 17)
  return {
    pulse: (0.5 - 0.5 * Math.cos(seconds * Math.PI * 2 / 0.75)) ** 2,
    hands: MathUtils.smoothstep(seconds, 0, 0.3) * (1 - MathUtils.smoothstep(seconds, 12, 12.8)),
    level: 1 - 0.53 * MathUtils.smoothstep(seconds, 0, 2) + 1.35 * rise - 0.82 * settle,
  }
}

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
function brightness(spill: string) {
  const rgb = parseInt(spill.slice(1), 16) || 0
  return (0.2126 * (rgb >> 16) + 0.7152 * ((rgb >> 8) & 255) + 0.0722 * (rgb & 255)) / 255
}
function softLight({ r, g, b, strength }: Reading) {
  const level = 0.48 + 0.58 * strength
  return new Vector4((0.075 + 0.86 * r) * level, (0.075 + 0.86 * g) * level, (0.075 + 0.86 * b) * level, 1)
}
export function detectedWash(reading: Reading & { zones?: Reading[] }): Wash {
  const { r, g, b, strength } = reading
  const grade = lampGrade(softLight(reading))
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
// The effect strengths that fade when a measured tempo changes the profile.
const fading = ['pyro', 'lasers', 'confetti', 'blinders', 'haze', 'reveal', 'sweeps', 'co2', 'fog'] as const

export class ShowLights {
  spill = ''
  rose = false
  sensing = false
  backdrop?: DebutBackdrop
  readonly cue = new Vector4()
  readonly grade = new Matrix3()
  readonly zones = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  readonly palette = new PenlightPalette()
  readonly sticks = this.palette.target
  readonly previousSticks = this.palette.previous
  readonly waveProgress = this.palette.progress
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
  private lastEnd = 0
  private stableEnd = 0
  applause = 0
  finishSong() {
    this.applause = 0
    this.launchConfetti(this.profile.confetti)
  }
  burstAge = Infinity
  lean = 0
  lift = 0

  // The effects that suit the current video and chapter. See show-profile.
  profile: Profile = resolveProfile({}, undefined)
  // The profile the effects fade toward after a tempo measured mid-song.
  private target = this.profile
  private mode = ''
  // The measured tempo the current profile was chosen with.
  private tempoHeard: number | null = null
  private chapter?: StagePlayer['chapter']
  // The house lights come up while nothing plays. A new song or chapter
  // returns through a short blackout, and the stage jets fire on the hit.
  house = 1
  private idle = Infinity
  private pendingReveal = true
  private revealAge = Infinity
  // The next video loads in a dimmed room and fades up when it plays. Only
  // songs played back to back, such as the chapters of one show, are
  // separated by a blackout. From the house lights or a dimmed load the room
  // is already changing, and a drop to black would only look abrupt.
  private loading = false
  private dim = 0
  private revealDark = true
  // Particle and flash clocks in wall-clock seconds. They keep running while
  // the video is paused. Infinity is idle and a negative age is scheduled.
  sparkAge = Infinity
  sparkPower = 0
  confettiAge = Infinity
  confettiAmount = 0
  // CO2 from the lip on a big hit, a drop and the finale, as at a live show.
  co2Age = Infinity
  co2Power = 0
  private lastCo2 = -Infinity
  // Low fog over the front of the stage, 0 to 1. Ballads lay it down.
  fog = 0
  // The moving lights come round to the seats on the same moments, 0 to 1.
  rush = 0
  private rushAge = Infinity
  private rushPower = 0
  // Seconds since the microphone last heard a strong beat.
  private hush = 0
  private flashAge = Infinity
  private flashPower = 0
  private hitAge = Infinity
  private hitPower = 0
  private lastSpark = -Infinity
  private lastHit = -Infinity
  private lastCue?: { spill: string }
  // Warm light thrown back onto the audience by the blinders and the jets.
  readonly glare = new Vector3()
  blinder = 0
  // Laser output after the profile, the music and the heat of the room.
  lasers = 0
  // Every cheer in the room warms the house. A full meter fires the finale.
  heat = 0
  climaxes = 0
  private cooldown = 0
  private lastCheer = -Infinity
  private now = 0
  // A wave from the viewer's own seat pulls a pair of lamps onto it. Another
  // wave extends the hold, so a held button never swings the lamps away.
  private spotHold = 0
  private spotLevel = 0
  get spot() {
    const x = this.spotLevel
    return x * x * (3 - 2 * x)
  }

  react(kind: Cheer, self = false) {
    this.cheer = 1
    if (kind === 'star' && this.burstAge > 1.6) this.burstAge = 0
    if (kind === 'wave' && this.reactions.x > 1.05) this.reactions.x = 0
    if (kind === 'heart' && this.reactions.y === 0) this.reactions.y = 1
    if (kind === 'clap') {
      this.reactions.z = 1
      // Even with several fans tapping together, let the palms open again.
      if (this.clapAge >= 0.4) this.clapAge = 0.11 * this.handClap.x
    }
    const pace = Math.min(1, (this.now - this.lastCheer) / cheerWindow)
    this.lastCheer = this.now
    this.heat = Math.min(1, this.heat + cheerHeat[kind] * (0.4 + 0.6 * pace))
    if (self && kind === 'wave') this.spotHold = 1.7
  }

  private launchConfetti(amount: number) {
    if (amount <= 0) return
    this.confettiAge = 0
    this.confettiAmount = amount
  }
  private fireSparks(power: number, delay = 0) {
    if (power <= 0) return
    this.sparkAge = -delay
    this.sparkPower = power
    this.lastSpark = this.now + delay
  }
  private fireCo2(power: number, delay = 0) {
    if (power <= 0) return
    this.co2Age = -delay
    this.co2Power = power
    this.lastCo2 = this.now + delay
  }
  private sweep(power: number, delay = 0) {
    if (power <= 0 || power < this.rush) return
    this.rushAge = -delay
    this.rushPower = power
  }
  // One soft flash at a time, at most two and a half a second, well within
  // the three-flash limit of WCAG 2.3.1.
  private flash(power: number) {
    if (power <= 0 || this.flashAge < 0.4) return
    const current = this.flashPower * Math.exp(-this.flashAge * 2.4)
    this.flashAge = 0
    this.flashPower = Math.max(power, current)
  }
  private hit(strength: number) {
    this.lastHit = this.now
    this.hitAge = 0
    this.hitPower = strength
    const { blinders, pyro, co2, sweeps } = this.profile
    this.flash(0.55 * strength * blinders)
    this.sweep(strength * sweeps)
    if (strength > 0.55 && pyro >= 0.8 && this.now - this.lastSpark > 12) this.fireSparks(pyro)
    else if (strength > 0.55 && co2 >= 0.5 && this.now - this.lastCo2 > 14) this.fireCo2(co2)
  }
  private climax() {
    this.climaxes++
    this.cooldown = climaxRest
    this.heat = 0.6
    const { confetti, pyro, blinders, co2, sweeps } = this.profile
    this.launchConfetti(confetti)
    if (pyro > 0.2) this.fireSparks(Math.max(0.55, pyro))
    if (co2 > 0.2) this.fireCo2(Math.max(0.6, co2), 0.4)
    if (blinders > 0) this.flash(Math.max(0.4, blinders))
    this.sweep(Math.max(0.6, sweeps))
    this.reactions.x = 0
    this.burstAge = 0
  }
  private revealLevel() {
    const t = this.revealAge
    if (t > 2.4) return 1
    const dark =
      Number(this.revealDark) *
      0.88 *
      MathUtils.smoothstep(t, 0, 0.3) *
      (1 - MathUtils.smoothstep(t, 0.45, 1.05))
    const punch = 0.3 * MathUtils.smoothstep(t, 0.6, 1) * (1 - MathUtils.smoothstep(t, 1, 2.2))
    return 1 + this.profile.reveal * (punch - dark)
  }

  /** The measured tempo the effects follow, if the viewer measured one. */
  get measuredTempo() {
    return this.tempoHeard
  }

  private fadeProfile(dt: number) {
    const k = 1 - Math.exp(-dt * 1.6)
    let settled = true
    for (const key of fading) {
      const gap = this.target[key] - this.profile[key]
      this.profile[key] += gap * k
      if (Math.abs(gap) > 0.002) settled = false
    }
    this.profile.name = this.target.name
    if (settled) this.profile = this.target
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
      rhythm?: { fraction: number | null; accent: number; measured?: number | null; listening?: boolean }
      effects?: EffectMode
      colorWave?: boolean
      finale?: boolean
      encore?: ReturnType<typeof encoreAt>
    },
  ) {
    const { reduced, blend, level, parallax, quiet } = settings
    const { song } = player
    this.now += dt
    // Follow the outgoing recording's clock, including seeks and bounded clips.
    // Reserve at most the final quarter so short clips never open on applause.
    const end = player.upperBound
    // On live streams getDuration advances with the live edge. Only trust
    // an unknown recording once the reported end has stopped moving.
    this.stableEnd = this.song === song && this.lastEnd === end ? this.stableEnd + dt : 0
    this.lastEnd = end
    const bounded = song.end || song.duration || !song.linked || this.stableEnd >= 4
    const remaining = end - player.position
    const clapTime = Math.min(4, (end - song.start) / 4)
    const clap = bounded && playing && !reduced && !settings.encore && settings.finale !== false &&
      settings.effects !== 'off' && remaining > 0 && remaining <= clapTime
    this.applause = clap ? MathUtils.smoothstep(clapTime - remaining, 0, Math.min(0.4, clapTime / 2)) : 0
    const changed = this.song !== song
    if (settings.encore && !reduced) {
      this.handClap.set(settings.encore.hands, settings.encore.pulse)
      this.clapAge = Infinity
    } else if (changed || reduced || this.clapAge === Infinity) {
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
      this.burstAge = Infinity
      this.reactions.set(3, 0, 0)
      this.response = this.cheer = 0
      this.sync.set(0, 0)
      this.spotHold = 0
      // A video picked during playback, or the next one in the playlist.
      this.loading = this.idle < 4
      this.hush = 0
    }
    // Every song, including each song of a recorded show, has an entrance.
    const entered = changed || player.chapter !== this.chapter
    if (entered) {
      this.chapter = player.chapter
      this.pendingReveal = true
      this.lastCue = undefined
    }
    const mode = settings.effects ?? 'auto'
    // Follow a measured tempo, but not each small revision of it, so a song
    // near a threshold doesn't switch its effects back and forth.
    const measured = settings.rhythm?.measured ?? null
    const heard =
      measured === null || this.tempoHeard === null || Math.abs(measured - this.tempoHeard) > 4
        ? measured
        : this.tempoHeard
    if (entered || mode !== this.mode || heard !== this.tempoHeard) {
      // A new song or setting starts on its own effects. A tempo measured
      // during a song fades them over instead of switching at once.
      const fade = !entered && mode === this.mode && !reduced
      this.mode = mode
      this.tempoHeard = heard
      this.target = resolveProfile(song, player.chapter, mode, heard)
      if (!fade) this.profile = this.target
    }
    if (this.profile !== this.target) this.fadeProfile(dt)
    const auto = !settings.mood || settings.mood === 'auto'
    const sensed = auto && blend ? settings.screenLight : undefined
    this.sensing = !!sensed
    this.rose = song.theme === 'rose' && auto && blend
    const customScene = song.scene && song.scene !== 'auto'
    const debut = customScene ? undefined : debutLighting(song.id, player.position)
    this.backdrop = debut?.backdrop
    let lighting: Wash
    if (!blend) lighting = waiting[song.show]
    else if (sensed) lighting = sensed
    else if (this.rose) lighting = roseSet
    else if (auto && customScene) lighting = waiting[song.show]
    else if (auto && debut) lighting = debut
    else lighting = cueAt(player.chapter?.program ?? song.show, player.lightingTime, settings.mood)
    this.spill = lighting.spill
    // A sudden rise of the stage light is a hit: a bright cue on the sheet or
    // a flash in a shared tab. Answer it on the audience, never on the video.
    if (playing && !reduced && this.lastCue && lighting !== this.lastCue && this.revealAge > 1.2) {
      const rise = brightness(lighting.spill) - brightness(this.lastCue.spill)
      if (rise > 0.12 && this.now - this.lastHit > 0.5) this.hit(Math.min(1, rise * 3))
    }
    this.lastCue = lighting
    const target = blend ? lighting.grade : neutral
    this.palette.update(
      player,
      target,
      sensed,
      dt,
      playing,
      !reduced && settings.colorWave !== false,
      this.applause > 0.5,
    )
    const k = changed || reduced ? 1 : 1 - Math.exp(-dt * 6)
    if (changed || reduced) this.grade.copy(target)
    else {
      for (let i = 0; i < 9; i++) this.grade.elements[i] += k * (target.elements[i] - this.grade.elements[i])
    }

    for (let i = 0; i < this.zones.length; i++) {
      const current = this.zones[i]
      const goal = lighting.zones?.[i]
      if (!goal) current.w = 0
      else if (changed || current.w === 0) current.copy(goal)
      else current.lerp(goal, k)
    }

    this.live += ((playing ? 1 : 0) - this.live) * (1 - Math.exp(-dt * 3))
    // A short buffer keeps the show running. A pause brings up the house,
    // and so does a next video that fails to start.
    this.idle = playing ? 0 : this.idle + dt
    if (playing) this.loading = false
    const cueing = this.loading && this.idle < 4.5
    const houseUp = this.idle > 1.2 && !cueing ? 1 : 0
    this.house = reduced
      ? 0
      : this.house + (houseUp - this.house) * (1 - Math.exp(-dt * (houseUp ? 1.1 : 1.6)))
    this.dim = reduced
      ? 0
      : this.dim + (Number(cueing) - this.dim) * (1 - Math.exp(-dt * (cueing ? 2.2 : 1.5)))
    if (reduced) this.pendingReveal = false
    else if (playing && this.pendingReveal) {
      this.pendingReveal = false
      this.revealAge = 0
      this.revealDark = this.house < 0.3 && this.dim < 0.1
      if (this.profile.pyro >= 0.5) this.fireSparks(this.profile.pyro, revealHit)
      // Only the fastest songs open on CO2. The rest keep it for later.
      if (this.profile.co2 >= 0.95) this.fireCo2(this.profile.co2, revealHit)
      this.sweep(this.profile.sweeps, revealHit)
    }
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
      this.revealAge = this.sparkAge = this.confettiAge = this.co2Age = this.rushAge = Infinity
      this.flashAge = this.hitAge = Infinity
      this.rush = this.fog = this.hush = 0
      this.spotHold = this.spotLevel = 0
      this.heat = this.lasers = this.cooldown = this.blinder = 0
      this.glare.set(0, 0, 0)
      return
    }
    this.revealAge += dt
    this.sparkAge += dt
    this.confettiAge += dt
    this.co2Age += dt
    this.rushAge += dt
    this.flashAge += dt
    this.hitAge += dt
    this.spotHold = Math.max(0, this.spotHold - dt)
    this.spotLevel = MathUtils.clamp(this.spotLevel + (this.spotHold > 0 ? dt / 0.35 : -dt / 0.8), 0, 1)
    this.cooldown = Math.max(0, this.cooldown - dt)
    if (this.heat >= 1 && !this.cooldown) this.climax()
    if (this.cooldown) this.heat = Math.min(this.heat, 0.9)
    this.heat = Math.max(0, this.heat - dt * (0.035 + 0.04 * this.heat))
    const fraction = settings.rhythm?.fraction ?? null
    this.sync.x += (Number(fraction !== null) - this.sync.x) * (1 - Math.exp(-dt * 3))
    const hit = settings.rhythm?.accent ?? 0
    this.sync.y += (hit - this.sync.y) * (1 - Math.exp(-dt * (hit > this.sync.y ? 35 : 12)))
    // A drop: the microphone hears a strong beat after three quiet seconds
    // of playback. A tapped tempo pulses on every beat and never counts.
    const kick = settings.rhythm?.listening ? hit : 0
    const lull = this.hush
    this.hush = kick > 0.35 || !settings.rhythm?.listening || this.live < 0.5 ? 0 : this.hush + dt
    if (kick > 0.7 && lull > 3) {
      this.sweep(0.9 * this.profile.sweeps)
      if (this.profile.co2 >= 0.5 && this.now - this.lastCo2 > 10) this.fireCo2(this.profile.co2)
    }
    const r = this.rushAge
    const swing =
      r < 0 ? 0 : this.rushPower * MathUtils.smoothstep(r, 0, 0.35) * Math.exp(-Math.max(0, r - 0.35) * 0.9)
    // A new swing starts from zero. Fade the last one at its own pace until
    // the new one overtakes it, so hits in quick succession never jerk the
    // beams back and forth.
    this.rush = Math.max(swing, this.rush * Math.exp(-dt * 0.9))
    // Fog rolls in over a few seconds and thins while the show is paused.
    const fog = this.profile.fog * (0.55 + 0.45 * this.live)
    this.fog += (fog - this.fog) * (1 - Math.exp(-dt * 0.45))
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
      Math.min(1, this.response + 0.57 * swell * this.live + 0.58 * this.sync.y + 0.42 * this.heat) *
      (1 - 0.34 * this.calm)
    const stage =
      beams * this.revealLevel() * (1 - 0.45 * this.house) * (1 - 0.62 * this.dim) * (1 + 0.18 * this.heat)
    this.cue.set(this.clock, this.houseBeat, energy, stage * (settings.encore?.level ?? 1))
    const flash =
      this.flashPower * MathUtils.smoothstep(this.flashAge, 0, 0.05) * Math.exp(-this.flashAge * 2.4)
    const jets =
      this.sparkPower *
      MathUtils.smoothstep(this.sparkAge, 0, 0.15) *
      (1 - MathUtils.smoothstep(this.sparkAge, sparkDuration - 0.3, sparkDuration + 0.5))
    const ember = 0.42 * jets * (0.92 + 0.08 * Math.sin(this.now * 23))
    const wash = (this.blinder = flash + 0.22 * this.applause * this.profile.blinders)
    this.glare.set(wash + ember, 0.78 * wash + 0.52 * ember, 0.56 * wash + 0.2 * ember)
    // Lasers need a dark room and a reason: the music, the room or a hit.
    const accent = this.hitPower * Math.exp(-this.hitAge * 1.6)
    const finale = this.cooldown > climaxRest - 6 ? 1 : 0
    const drive = Math.min(
      1,
      1.4 * Math.max(0, energy - 0.3) + 0.9 * Math.max(0, this.heat - 0.25) + 0.8 * accent + finale,
    )
    const lasers = this.profile.lasers * drive * this.live * (1 - this.house)
    this.lasers += (lasers - this.lasers) * (1 - Math.exp(-dt * 5))
    // Small, eye-level weight shifts. No sensor permission, no motion of
    // the player plane, and no jumps when the YouTube clock skips.
    const arc = (this.houseBeat * Math.PI) / 8
    const amplitude = parallax ? (0.33 + 0.67 * this.live) * (1 - 0.34 * this.calm) : 0
    this.lean = amplitude * (0.031 * Math.sin(arc) + 0.009 * Math.sin(this.clock * 1.17))
    this.lift = amplitude * (0.011 * Math.sin(2 * arc - 0.31) + 0.005 * Math.cos(this.clock * 2.3))
  }
}
