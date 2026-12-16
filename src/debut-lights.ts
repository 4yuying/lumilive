import { Vector4 } from 'three'
import { debutId, debutSingleId } from './setlist.ts'
import { lampGrade } from './spatial-light.ts'

export type DebutBackdrop = 'diamonds' | 'pastel'

// Display RGB at the two wings, truss and apron. Keep the pink runway
// independent of the warm spots in Booo! and the blue MC lighting.
function tint(rgb: number) {
  return new Vector4(rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255).divideScalar(255)
}
function look(spill: string, left: number, roof: number, floor: number, right = left, backdrop: DebutBackdrop = 'diamonds') {
  const zones = [left, right, roof, floor].map(tint)
  const hall = zones[0].clone().lerp(zones[1], 0.5).lerp(zones[2], 0.25)
  return { spill, zones, grade: lampGrade(hall), backdrop }
}

const title = look('#999ac8', 0xc6bcff, 0xedf6ff, 0xabb1fb, 0xa2dcff, 'pastel')
const lounge = look('#c698b4', 0xffa7bc, 0xffedca, 0xe0bdff, 0x91e6d9, 'pastel')
const cafe = look('#af7767', 0xffbf86, 0xffeab8, 0xc5847b, 0xffb3a3, 'pastel')
const dark = look('#040417', 0x232443, 0x353652, 0x141228)
const scarlet = look('#760a13', 0xff171b, 0xff5d2b, 0xc30a1b)
const crimson = look('#400619', 0xd00e29, 0xec3448, 0x630625)
const clash = look('#59105a', 0x6020ef, 0xff40b8, 0x3722be, 0xff1437)
const cobalt = look('#101078', 0x2321fb, 0x646dff, 0x1f1bc0)
const violet = look('#361584', 0x7732ff, 0xe674ff, 0x5921da)
const indigo = look('#161342', 0x514ec6, 0x9d9bfd, 0x373485)
const iris = look('#353074', 0x7e78fc, 0xceccff, 0x746fff)
const lilac = look('#706da9', 0xa19dff, 0xf1edff, 0xaea3fc)
const runway = look('#6563a7', 0x9892ff, 0xf6eaff, 0xd89bff)
const lemon = look('#947531', 0xffdd49, 0xfff287, 0xd599fc, 0xffb24a)
const peach = look('#aa6d68', 0xff9e7e, 0xffed8a, 0xdfa4ff, 0xff8bba)
const gold = look('#957921', 0xffec47, 0xfffaac, 0xffc43d)
const frost = look('#376d8a', 0x69d9ff, 0xe1faff, 0x6cc2fa)
const pearl = look('#868695', 0xfff9df, 0xfffdeb, 0xe5e4ff)
const silver = look('#494961', 0xbdbfe5, 0xfaf9ff, 0xabb1e7)
const mist = look('#999ec4', 0xd2daff, 0xfcfcff, 0xdce1ff)

// The standalone upload cuts directly to the last performance. Keep this
// song's cues in seconds from that cut, separate from the Weekend version.
type Cue = [number, ReturnType<typeof look>]
const single: Cue[] = [
  [0, iris], [7, indigo], [18, lilac], [24, iris], [28, indigo], [32, iris],
  [42, indigo], [55, iris], [62, indigo], [69, lilac], [78, iris], [84, lilac],
  [88, indigo], [104, violet], [126, indigo], [130, violet], [138, iris],
  [144, violet], [148, lilac], [153, iris], [162, lilac], [172, indigo],
  [183, lilac], [190, indigo], [204, lilac], [207.8, dark],
]

// Absolute show time, including cuts to the studio and the title cards.
// These are visual landmarks from the player previews, not frame timecodes.
const show: Cue[] = [
  [0, title],
  // 絶頂讃歌
  [105, dark], [116, scarlet], [129, frost], [139, scarlet], [170, crimson],
  [181, frost], [191, scarlet], [217, crimson], [254, scarlet], [271, frost], [292, iris],
  // unravel
  [300, indigo], [310, cobalt], [331, clash], [341, cobalt], [362, scarlet],
  [400, violet], [412, clash], [422, dark], [432, violet], [442, scarlet],
  [451, cobalt], [462, crimson], [472, scarlet], [482, violet], [502, scarlet],
  [512, violet], [532, dark], [550, title], [570, lounge],
  // Booo!
  [2005, title], [2018, lemon], [2070, peach], [2090, lemon], [2110, frost],
  [2130, lemon], [2150, runway], [2170, peach], [2180, lemon],
  // ソワレ
  [2192, dark], [2199, lilac], [2210, pearl], [2220, iris], [2240, violet],
  [2250, gold], [2260, pearl], [2280, iris], [2300, gold], [2310, pearl],
  [2330, gold], [2340, frost], [2350, iris], [2360, violet], [2380, gold],
  [2390, iris], [2400, gold], [2420, pearl], [2430, title], [2447, cafe], [3530, lounge],
  // スパークル
  [3955, title], [3968, dark], [3976, silver], [4034, mist], [4065, silver],
  [4095, frost], [4125, silver], [4135, mist], [4205, silver], [4215, frost],
  [4235, silver], [4295, pearl], [4315, frost], [4345, silver], [4375, runway],
  // ののの音々ネ！ and closing remarks
  [4405, dark],
  ...single.map(([time, wash]): Cue => [4408 + time, wash]),
  [4616, runway], [4820, title],
]

export function debutLighting(id: string, seconds: number) {
  const cues = id === debutId ? show : id === debutSingleId ? single : undefined
  if (!cues) return
  for (let i = cues.length - 1; i > 0; i--) {
    if (seconds >= cues[i][0]) return cues[i][1]
  }
  return cues[0][1]
}
