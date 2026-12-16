import type { Chapter } from './setlist'
import type { Show, StudioTheme } from './player'

// The effects suit the material, not one global switch. Read what every
// video already declares: the set, the tempo of the current song and the
// chapter title. A spoken segment gets no pyro, a ballad no laser fans.
export type EffectMode = 'auto' | 'full' | 'soft' | 'off'
export type ProfileName = 'arena' | 'anthem' | 'ballad' | 'talk' | 'stream'
export interface Profile {
  name: ProfileName
  /** Stage jets at a song's entrance, on a big cue and at the climax. */
  pyro: number
  /** Laser fans over the audience. */
  lasers: number
  /** Tape and paper cannons at the end of a video and at the climax. */
  confetti: number
  /** Warm flashes from the rig onto the audience. */
  blinders: number
  /** Haze over the audience, 1 in the arena. */
  haze: number
  /** How dark the room goes before a song returns, 0 to 1. */
  reveal: number
  /** Moving lights swung toward the seats, around the player. */
  sweeps: number
  /** CO2 jets on a big hit, a drop and at the climax. */
  co2: number
  /** Low fog over the front of the stage, mostly for ballads. */
  fog: number
}
type Weights = Omit<Profile, 'name'>

export const profileNames: Record<ProfileName, string> = {
  arena: '演唱會',
  anthem: '熱力全開',
  ballad: '抒情',
  talk: '談話',
  stream: '歌回',
}
export const effectModes: Record<EffectMode, string> = {
  auto: '自動',
  full: '全開',
  soft: '柔和',
  off: '停用',
}

const weights: Record<ProfileName, Weights> = {
  arena: {
    pyro: 0.85,
    lasers: 0.75,
    confetti: 1,
    blinders: 0.85,
    haze: 1,
    reveal: 1,
    sweeps: 0.85,
    co2: 0.8,
    fog: 0.3,
  },
  anthem: { pyro: 1, lasers: 1, confetti: 1, blinders: 1, haze: 1.1, reveal: 1, sweeps: 1, co2: 1, fog: 0.2 },
  ballad: {
    pyro: 0,
    lasers: 0.15,
    confetti: 0.7,
    blinders: 0.3,
    haze: 1.25,
    reveal: 0.6,
    sweeps: 0.5,
    co2: 0,
    fog: 1,
  },
  talk: {
    pyro: 0,
    lasers: 0,
    confetti: 0.45,
    blinders: 0.2,
    haze: 0.7,
    reveal: 0.25,
    sweeps: 0.15,
    co2: 0,
    fog: 0,
  },
  stream: {
    pyro: 0.35,
    lasers: 0.35,
    confetti: 0.8,
    blinders: 0.45,
    haze: 0.8,
    reveal: 0.7,
    sweeps: 0.6,
    co2: 0.4,
    fog: 0.3,
  },
}
const manual: Record<Exclude<EffectMode, 'auto'>, Weights> = {
  full: { pyro: 1, lasers: 1, confetti: 1, blinders: 1, haze: 1.1, reveal: 1, sweeps: 1, co2: 1, fog: 0.6 },
  soft: {
    pyro: 0,
    lasers: 0.15,
    confetti: 0.6,
    blinders: 0.3,
    haze: 0.9,
    reveal: 0.4,
    sweeps: 0.5,
    co2: 0,
    fog: 0.8,
  },
  off: { pyro: 0, lasers: 0, confetti: 0, blinders: 0, haze: 0.6, reveal: 0, sweeps: 0, co2: 0, fog: 0 },
}

// Setlists and pasted timestamps name their spoken parts in many ways. An
// English word counts only as the start of a title and not followed by another
// word, so "Opening Talk" or "1. MC" is talk but "Talk Me Down" is a song.
const spoken =
  /^[\s\d.#【\[(（-]*(?:(?:free|opening|ending)\s+)?(?:mc|talk|opening|ending|intro|outro)(?!\s*[a-z])|トーク|雑談|ざつだん|おしゃべり|オープニング|エンディング|待機|配信開始|休憩|告知|お知らせ|自己紹介|挨拶|あいさつ|閒聊|闲聊|聊天|開場|開台|休息|잡담|토크|오프닝|엔딩/i
const gentle =
  /バラード|ballad|acoustic|アコースティック|弾き語り|アカペラ|a ?cappella|ピアノ|piano|lullaby|子守唄|子守歌|抒情|발라드|어쿠스틱/i

type Source = {
  show?: Show
  theme?: StudioTheme
  bpm?: number
  title?: string
  portrait?: boolean
  duration?: number
}

// Below this tempo a song counts as a ballad.
const slow = 100

// A tempo the viewer measured, by tapping or with the microphone, wins over
// the preset, which is only a guess for most streams. Tapping or hearing every
// other beat is common, so half or double the preset counts as the preset.
export function heardTempo(preset: number, measured?: number | null) {
  if (!measured) return preset
  const tempo =
    [measured, measured / 2, measured * 2].find((bpm) => Math.abs(bpm / preset - 1) <= 0.08) ?? measured
  // A slow tap is often every other beat of a fast song, so it only makes a
  // ballad of a song whose preset is already slow.
  return tempo < slow && preset >= slow ? preset : tempo
}

export function detectProfile(
  song: Source,
  chapter?: Pick<Chapter, 'title' | 'bpm' | 'program'>,
  measured?: number | null,
): ProfileName {
  const title = (chapter?.title ?? '').trim()
  const tempo = heardTempo(chapter?.bpm ?? song.bpm ?? 120, measured)
  if (chapter?.program === 'talk' || spoken.test(title)) return 'talk'
  if (gentle.test(title) || tempo < slow) return 'ballad'
  if (song.show === 'red' || song.show === 'blue') return tempo >= 150 ? 'anthem' : 'arena'
  // A studio broadcast is a stream unless the song itself is fast. Hours of
  // portrait karaoke without a setlist are mostly conversation and requests.
  if (tempo >= 150) return 'arena'
  return 'stream'
}

export function resolveProfile(
  song: Source,
  chapter: Pick<Chapter, 'title' | 'bpm' | 'program'> | undefined,
  mode: EffectMode = 'auto',
  measured?: number | null,
): Profile {
  const name = detectProfile(song, chapter, measured)
  const base = mode === 'auto' ? weights[name] : manual[mode]
  const profile = { name, ...base }
  // Haze reads as milk over the bright pastel sets. The arena stays dense.
  if (song.show === 'studio') {
    profile.haze *=
      song.theme === 'lilac' ? 0.4 : song.theme === 'rose' ? 0.62 : song.theme === 'night' ? 0.9 : 0.75
    profile.blinders *= 0.8
    profile.fog *= song.theme === 'lilac' || song.theme === 'rose' ? 0.6 : 0.85
  }
  // Long unlabelled recordings are mostly talk. Keep the jets for the climax,
  // unless the viewer measured the tempo of a song that is playing.
  if (mode === 'auto' && !chapter && !measured && song.show === 'studio' && (song.duration ?? 0) > 2700) {
    profile.pyro = Math.min(profile.pyro, 0.25)
    profile.co2 = Math.min(profile.co2, 0.25)
  }
  return profile
}
