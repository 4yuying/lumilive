// Chapters use absolute seconds in the official YouTube video. The lighting
// and rhythm clock starts at zero for each song, including after a seek.
export const weekendId = 'E_DAFCbFGzs'
export const weekend = [
  { start: 0, title: 'IRIS OUT', bpm: 135, program: 'red' },
  { start: 152, title: 'ののの音々ネ！', bpm: 137, program: 'nono' },
  { start: 362, title: 'MC', bpm: 84, program: 'talk' },
  { start: 411, title: 'ロクデナシテンシ', bpm: 130, program: 'angel' },
  { start: 590, title: 'HYPE SEEKER', bpm: 165, program: 'hype' },
  { start: 769, title: 'Princess Viral', bpm: 134, program: 'blue' },
] as const
// The earlier show has a different performance and lighting for the
// two returning songs. Keep its timings and cues separate from 12.0.
export const weekendTenId = '9AmTzWOnS3U'
export const weekendTen = [
  { start: 0, title: '絶対零度', bpm: 110.5, program: 'absoluteZero' },
  { start: 195, title: 'アルテマ', bpm: 92, program: 'ultima' },
  { start: 469, title: 'あいつら全員同窓会', bpm: 131, program: 'reunion' },
  { start: 725, title: 'ロクデナシテンシ', bpm: 130, program: 'angelTen' },
  { start: 904, title: 'HYPE SEEKER', bpm: 165, program: 'hypeTen' },
] as const
export type Chapter = {
  start: number
  title: string
  bpm: number
  program?: (typeof weekend | typeof weekendTen)[number]['program']
}

// 3D debut. Keep the short lead-ins to the live numbers, and mark the
// interludes separately so the last song does not run through the Q&A.
export const debutId = 'AMzDN9SFJvw'
export const debutSingleId = 'SJ-MTir6zNU'
export const debut = [
  { start: 0, title: '待機', bpm: 84 },
  { start: 105, title: '絶頂讃歌', bpm: 140 },
  { start: 300, title: 'unravel', bpm: 135 },
  { start: 564, title: 'MC・3Dお披露目', bpm: 84 },
  { start: 845, title: 'MC・撮影会 ①', bpm: 84 },
  { start: 1380, title: 'MC・撮影会 ②', bpm: 84 },
  { start: 2013, title: 'Booo!', bpm: 110 },
  { start: 2192, title: 'ソワレ', bpm: 176 },
  { start: 2447, title: 'MC・マシュマロ読み', bpm: 84 },
  { start: 3541, title: 'MC・みんなへの手紙', bpm: 84 },
  { start: 3968, title: 'スパークル', bpm: 62 },
  { start: 4380, title: 'MC・新曲発表', bpm: 84 },
  { start: 4405, title: 'ののの音々ネ！', bpm: 137 },
  { start: 4620, title: 'MC・新曲紹介', bpm: 84 },
  { start: 4810, title: 'エンディング', bpm: 84 },
] as const

// Public setlists mark approximate song entries. Spoken introductions and
// the title displayed by the broadcast may lead or trail a mark slightly.
// Reuse known tempos, with a steady house beat for other requests.
const tempos = new Map<string, number>([...weekend, ...weekendTen].map(({ title, bpm }) => [title, bpm]))
tempos.set('残響散歌', 171)
function setlist(rows: [number, string][]): Chapter[] {
  return rows.map(([start, title]) => ({ start, title, bpm: tempos.get(title) ?? (start === 0 ? 84 : 120) }))
}

const lists = new Map<string, readonly Chapter[]>([
  [weekendId, weekend],
  [weekendTenId, weekendTen],
  [debutId, debut],
  [
    'N6iEdW5cpzk',
    setlist([
      [0, 'オープニング'],
      [139, '不可幸力'],
      [470, '残響散歌'],
      [733, 'ロキ'],
      [1056, '少女レイ'],
      [1380, 'リードコントロール'],
      [1605, '海馬成長痛'],
      [1900, 'INSANE'],
      [2145, 'Teeth'],
      [2270, '一二三'],
      [2520, 'IRIS OUT'],
      [2758, 'ヒバナ'],
      [2900, 'G4L'],
      [3130, 'クスシキ'],
      [3409, 'シャルル'],
      [3640, '雨とカプチーノ'],
      [4040, 'プロポーズ'],
      [4217, 'しわあわせ'],
      [4626, '阿修羅ちゃん'],
      [4875, '私は最強'],
      [5141, 'ビビデバ'],
      [5327, 'トウキョウ・シャンディ・ランデヴ'],
      [5548, 'フォニイ'],
      [5745, 'ハイド・アンド・シーク'],
      [5992, 'きゅうくらりん'],
      [6130, 'ロウワー'],
      [6361, 'ウタカタララバイ'],
      [6622, 'ラヴィ'],
      [6937, 'グッバイ宣言'],
      [7142, 'ヴィラン'],
      [7561, 'ののの音々ネ！'],
      [7761, 'Failurere'],
      [7945, 'Princess Viral'],
      [8215, 'Princess Viral（アカペラ）'],
      [8495, 'Superstar'],
      [8820, 'Lovers'],
      [9081, 'トリコ'],
      [9546, 'メルト'],
      [9646, 'にゃん酷の天使のテーゼ(アカペラ)'],
      [9851, '琥珀色の街、上海蟹の朝'],
      [10250, 'All I Want For Christmas Is You'],
      [10544, 'プロポーズ-なとり'],
      [10745, '浴槽とネオンテトラ'],
      [10903, 'ワンルーム・オール・ザット・ジャズ'],
      [11185, 'ドンキホーテの歌〜ミラクルショッピング'],
      [11490, 'すぱちゃ読み'],
      [12072, '告知'],
      [12417, 'すぱちゃ読み'],
    ]),
  ],
  [
    'tIBG9ymUNFU',
    setlist([
      [0, '待機'],
      [198, '配信開始'],
      [238, '踊'],
      [543, '丸ノ内サディスティック'],
      [821, '休日にカラオケいってた'],
      [1142, 'IRIS OUT'],
      [1446, 'ブレーメン'],
      [1795, 'お勉強しといてよ'],
      [2181, 'CH4NGE'],
      [2363, 'プレイ'],
      [2610, 'Drop'],
      [2830, 'ハイド・アンド・シーク'],
      [3086, 'プロポーズ（なとり）'],
      [3394, '一二三'],
      [3822, 'ひゅるりらぱっぱ'],
      [4140, 'メランコリーキッチン'],
      [4444, '残機'],
      [4770, 'ファタール'],
      [5014, 'ビビデバ'],
      [5314, 'セレナーデ'],
      [5712, 'プロポーズ（内緒のピアス）'],
      [5893, 'フェイキング・オブ・コメディ'],
      [6237, 'Shape Of You'],
      [6559, 'HYPE SEEKER'],
      [6741, 'ロクデナシテンシ'],
      [6967, 'Failurere'],
      [7152, 'Princess Viral'],
      [7524, 'ちょいまち'],
      [7549, '70万人達成'],
      [7568, 'アルテマ'],
      [7928, 'ありゃ'],
      [7966, '約束'],
      [8340, '元気に挨拶'],
      [8387, '提供は音ノ乃のの'],
    ]),
  ],
  [
    'i9igSuaWcE4',
    setlist([
      [0, 'オープニング'],
      [530, '海馬成長痛'],
      [833, '不可幸力'],
      [1455, 'ひゅるりらぱっぱ'],
      [2360, 'MC'],
    ]),
  ],
  [
    'Gv52cL0bmTk',
    setlist([
      [0, 'オープニング'],
      [18, '海馬成長痛'],
      [395, '不可幸力'],
      [610, 'Insane'],
      [780, '踊'],
      [990, '長く短い祭'],
      [1259, 'ひゅるりらぱっぱ'],
      [1463, '残機'],
      [1752, 'プロポーズ'],
    ]),
  ],
  [
    '2nFCvxTjr-Q',
    setlist([
      [0, 'オープニング'],
      [252, 'ハイド・アンド・シーク'],
      [520, 'フォニイ'],
      [737, 'フォニイ（アカペラ）'],
      [856, 'モエチャッカファイア'],
      [1054, 'ブリキノダンス'],
      [1305, 'Mela!'],
      [1606, '群青（ショート）'],
      [1711, '新時代'],
      [2037, '海馬成長痛'],
      [2285, 'CH4NGE'],
      [2567, 'お気に召すまま'],
      [2878, '夜もすがら君想う'],
      [3018, 'ハミング'],
      [3182, '欲望に満ちた青年団'],
      [3441, 'Flamingo'],
      [3609, 'ソワレ'],
      [3940, '一二三'],
      [4380, 'プレイ'],
      [4650, 'ラヴィ'],
      [4903, '残酷な天使のテーゼ'],
      [5228, 'マジか'],
      [5340, 'Failurere'],
      [5578, 'Princess Viral'],
      [6063, 'マーシャル・マキシマイザー'],
      [6242, 'カワキヲアメク'],
      [6402, 'プロポーズ（なとり）'],
      [6668, '右肩の蝶'],
      [7037, '劣等上等'],
      [7251, 'Ginger'],
      [7577, '金木犀/なとり'],
      [7731, 'ターミナル'],
      [7897, 'IRIS OUT'],
      [8588, 'ワールドイズマイン（アカペラ）'],
      [8716, 'ワールドイズマイン CPK! Remix'],
      [9032, '君じゃなきゃダメみたい'],
      [9447, 'キセキ'],
      [9630, 'G4L'],
      [9940, 'ドン・キホーテの歌〜ミラクルショッピング〜'],
    ]),
  ],
])
export function chaptersFor(id: string) {
  return lists.get(id)
}

export function chapterAt(id: string, position: number): Chapter | undefined {
  const list = chaptersFor(id)
  if (!list) return
  for (let i = list.length - 1; i >= 0; i--) {
    if (position >= list[i].start) return list[i]
  }
}

export function linkStart(params: URLSearchParams, duration: number) {
  const value = params.get('t') ?? params.get('start') ?? ''
  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/)
  if (!parts) return 0
  const seconds = Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0)
  return seconds < duration ? seconds : 0
}
