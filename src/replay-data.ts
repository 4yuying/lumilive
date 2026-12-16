import { clockSeconds } from './timeline.mjs'

export type Message = { time: number; author: string; text: string }
export type Archive = Map<string, Message[]>

const valid = (s: unknown, limit: number): s is string =>
  typeof s === 'string' && !!s.trim() && s.length <= limit * 2 && Array.from(s).length <= limit

function add(archive: Archive, id: unknown, line: Record<string, unknown>) {
  if (typeof id !== 'string' || !/^[\w-]{11}$/.test(id)) throw new Error()
  const { author, text } = line
  const time = typeof line.time === 'string' ? clockSeconds(line.time) : line.time
  if (
    typeof time !== 'number' ||
    !Number.isFinite(time) ||
    time < 0 ||
    !valid(author, 100) ||
    !valid(text, 200)
  )
    throw new Error()
  if (!archive.has(id)) {
    if (archive.size >= 10) throw new RangeError()
    archive.set(id, [])
  }
  const messages = archive.get(id)!
  if (messages.length >= 50_000) throw new RangeError()
  messages.push({ time, author: author.trim(), text: text.trim() })
}

// Four columns with a header. Read quoted delimiters, embedded newlines and
// doubled quotes without splitting an entire spreadsheet into separate cells.
function readSheet(raw: string, sep: string, archive: Archive) {
  let field = '',
    row: string[] = []
  let quoted = false,
    closed = false,
    header = false
  for (let i = 0; i <= raw.length; i++) {
    const c = raw[i] ?? '\n'
    if (quoted) {
      if (c !== '"') field += c
      else if (raw[i + 1] === '"') {
        field += '"'
        i++
      } else {
        quoted = false
        closed = true
      }
    } else if (c === sep || c === '\n' || c === '\r') {
      row.push(field.trim())
      field = ''
      closed = false
      if (c === sep) {
        if (row.length >= 4) throw new Error()
        continue
      }
      if (c === '\r' && raw[i + 1] === '\n') i++
      if (row.length === 1 && row[0] === '') {
        row = []
        continue
      }
      if (row.length !== 4) throw new Error()
      if (!header) {
        if (row.join(',') !== 'videoId,time,author,text') throw new Error()
        header = true
      } else {
        const [id, stamp, author, text] = row
        const time = /^\d+(?:\.\d+)?$/.test(stamp) ? Number(stamp) : stamp
        add(archive, id, { time, author, text })
      }
      row = []
    } else if (closed) throw new Error()
    else if (c === '"' && !field) quoted = true
    else field += c
    if (field.length > 400) throw new Error()
  }
  if (quoted) throw new Error()
}

export async function readArchives(files: File[], current: string, existing?: Archive): Promise<Archive> {
  if (!files.length) throw new Error()
  const mib = 1024 * 1024
  if (
    files.length > 10 ||
    files.some((f) => f.size > 5 * mib) ||
    files.reduce((n, f) => n + f.size, 0) > 15 * mib
  )
    throw new RangeError()
  const next: Archive = new Map(existing)
  const changed = new Set<string>()
  let loaded = 0
  for (const file of files) {
    const raw = (await file.text()).replace(/^\uFEFF/, '')
    const items: Archive = new Map()
    if (/\.(csv|tsv)$/i.test(file.name)) {
      readSheet(raw, /\.tsv$/i.test(file.name) ? '\t' : ',', items)
    } else {
      const data = JSON.parse(raw)
      if (!Array.isArray(data?.messages) || !data.messages.length) throw new Error()
      if (data.messages.length > 50_000) throw new RangeError()
      for (const line of data.messages) add(items, data.videoId, line)
    }
    if (!items.size) throw new Error()
    for (const [videoId, messages] of items) {
      if ((!existing && videoId !== current) || changed.has(videoId)) throw new Error()
      changed.add(videoId)
      loaded += messages.length
      if (loaded > 100_000) throw new RangeError()
      messages.sort((a, b) => a.time - b.time)
      next.set(videoId, messages)
    }
    if (next.size > 10) throw new RangeError()
  }
  if ([...next.values()].reduce((n, lines) => n + lines.length, 0) > 100_000) throw new RangeError()
  return next
}

export function firstMessage(messages: Message[], target: number) {
  let lo = 0,
    hi = messages.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (messages[mid].time < target) lo = mid + 1
    else hi = mid
  }
  return lo
}
