import { parseTimeline } from '../src/timeline.mjs'

// A deployment key is only used for the recordings programmed by the venue.
// Other links can always use the local timestamp importer.
const shows = new Set([
  '88dUBcRyO8w',
  'E_DAFCbFGzs',
  '9AmTzWOnS3U',
  'AMzDN9SFJvw',
  'SJ-MTir6zNU',
  'N6iEdW5cpzk',
  'tIBG9ymUNFU',
  'Gv52cL0bmTk',
  'i9igSuaWcE4',
  '2nFCvxTjr-Q',
  'qKUB-P6qfAU',
  'DD882w-CWFI',
])
const recent = new Map()

async function get(resource, query, key) {
  const url = new URL('https://www.googleapis.com/youtube/v3/' + resource)
  url.search = new URLSearchParams({ part: 'snippet', ...query }).toString()
  const response = await fetch(url, {
    headers: { 'X-Goog-Api-Key': key },
    signal: AbortSignal.timeout(6000),
    redirect: 'error',
  })
  if (resource === 'commentThreads' && response.status === 403) {
    const detail = await response.json()
    if (detail?.error?.errors?.some((e) => e.reason === 'commentsDisabled')) return []
  }
  if (!response.ok) throw new Error('lookup')
  const data = await response.json()
  return data.items ?? []
}

async function lookup(id, key) {
  const videos = await get('videos', { id, fields: 'items(snippet/description)' }, key)
  if (!videos.length) return { marks: [] }
  let marks = parseTimeline(videos[0]?.snippet?.description)
  if (marks.length >= 2) return { marks, source: 'description' }
  const threads = await get(
    'commentThreads',
    {
      videoId: id,
      textFormat: 'plainText',
      order: 'relevance',
      maxResults: '100',
      fields: 'items(snippet/topLevelComment(id,snippet/textDisplay))',
    },
    key,
  )
  let comment
  for (const thread of threads) {
    const item = thread.snippet?.topLevelComment
    const candidate = parseTimeline(item?.snippet?.textDisplay)
    // Use a single time axis. Combining lists can split a song in two.
    if (candidate.length >= 2 && candidate.length > marks.length && /^[\w-]{1,100}$/.test(item?.id ?? '')) {
      comment = item.id
      marks = candidate
    }
  }
  return comment ? { marks, source: 'comment', comment } : { marks: [] }
}

export default async function handler(req, res) {
  const send = (code, data) => {
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': code === 200 ? 'public, s-maxage=600, max-age=60' : 'no-store',
    })
    res.end(JSON.stringify(data))
  }
  const id = new URL(req.url, 'https://localhost').searchParams.get('id')
  if (req.method !== 'GET' || !shows.has(id)) return send(404, {})
  const key = process.env.YOUTUBE_DATA_API_KEY
  if (!key) return send(503, {})
  let entry = recent.get(id)
  if (!entry || Date.now() >= entry.until) {
    entry = { until: Date.now() + 600000, result: lookup(id, key) }
    recent.set(id, entry)
  }
  try {
    send(200, { id, ...(await entry.result) })
  } catch {
    // Briefly coalesce failures too, to avoid bursts against the API quota.
    entry.until = Math.min(entry.until, Date.now() + 30000)
    send(502, {})
  }
}
