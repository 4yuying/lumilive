// Shared by local file import and the optional YouTube Data API route.
// Timestamps count from video zero, including any pre-show waiting room.
export function clockSeconds(value) {
  const match = value.trim().match(/^(?:(\d{1,3}):([0-5]\d)|(\d{1,4})):([0-5]\d(?:\.\d{1,3})?)$/)
  if (!match) return NaN
  return Number(match[1] ?? 0) * 3600 + Number(match[2] ?? match[3]) * 60 + Number(match[4])
}

const stamp = /(?<![\d:])(\d{1,4}:\d{2}(?::\d{2})?)(?![\d:])/u
const range = /^\s*[\])】]?\s*(?:→|[-–—~〜～]|to)\s*(\d{1,4}:\d{2}(?::\d{2})?)(?![\d:])/iu
const prefix = /^\s*(?:[\[(【]?(?:[Mm＃#]\s*)?\d{1,3}[.、)\]】\s]+)?\s*[-–—｜|•·:〜~～→]+\s*/u

export function parseTimeline(value, duration = 31536000) {
  if (typeof value !== 'string' || value.length > 24000 || !Number.isFinite(duration)) return []
  const marks = new Map()
  for (const raw of value.split(/\r\n?|\n/u)) {
    const row = raw.replace(/[０-９：]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).trim()
    const match = stamp.exec(row)
    if (!match) continue
    const start = clockSeconds(match[1])
    if (!Number.isInteger(start) || start >= duration || marks.has(start)) continue
    const before = row.slice(0, match.index).replace(/[\s\[【(｜|•·\-–—]+$/u, '')
    let after = row.slice(match.index + match[1].length)
    const span = range.exec(after)
    let end
    if (span) {
      end = clockSeconds(span[1])
      if (!Number.isInteger(end) || end <= start || end > Math.ceil(duration)) continue
      after = after.slice(span[0].length)
    }
    after = after
      .replace(/^[\s\])】]+/u, '')
      .replace(prefix, '')
      .trim()
    const title = (after || before).replace(/^(?:[Mm＃#]\s*)?\d{1,3}[.、)]\s+/u, '').trim()
    if (
      !title ||
      title.length > 80 ||
      !/[\p{L}\p{N}\p{S}]/u.test(title) ||
      /[<>\p{Cc}\p{Cs}\p{Bidi_Control}]|https?:\/\//iu.test(title) ||
      stamp.test(title)
    )
      continue
    marks.set(start, { start, title, end })
    if (marks.size > 100) return []
  }
  const results = [...marks.values()].sort((a, b) => a.start - b.start)
  for (let i = 0; i < results.length; i++) {
    const next = results[i + 1]?.start
    const mark = results[i]
    if (next !== undefined && (!mark.end || next < mark.end)) mark.end = next
  }
  return results
}
