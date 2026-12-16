import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clockSeconds, parseTimeline } from '../src/timeline.mjs'
import handler from '../api/setlist.mjs'

test('builds a chronological setlist and retains excluded chapters as end boundaries', () => {
  const rows = parseTimeline(
    [
      'set list ✨',
      '曲名 15:04',
      '[7:49] ３曲目',
      '0:00  絶対零度',
      '０３：１５ — アルテマ',
      '0:00 duplicate',
      '12:05 – 15:00 MC',
      '25:00 out of range',
      '02:72 typo',
      '09:00 <script>',
      '00:02 https://example.com',
    ].join('\n'),
    1095,
  )
  assert.deepEqual(rows, [
    { start: 0, end: 195, title: '絶対零度' },
    { start: 195, end: 469, title: 'アルテマ' },
    { start: 469, end: 725, title: '3曲目' },
    { start: 725, end: 900, title: 'MC' },
    { start: 904, end: undefined, title: '曲名' },
  ])
  assert.equal(clockSeconds('1:39:52'), 5992)
  assert.equal(clockSeconds('99:52.5'), 5992.5)
  assert.ok(Number.isNaN(clockSeconds('1:60:42')))
  assert.equal(parseTimeline('9:00 – 8:20 invalid').length, 0)
  assert.equal(parseTimeline('7:00 ' + 'a'.repeat(81)).length, 0)
})

function request(id, method = 'GET') {
  const res = {
    writeHead(status) {
      this.code = status
    },
    end(value) {
      this.body = JSON.parse(value)
    },
  }
  return handler({ url: '/api/setlist?id=' + id, method }, res).then(() => res)
}
test('public lookup only queries allowed videos, preferring the description and caching a single comment', async (t) => {
  const saved = process.env.YOUTUBE_DATA_API_KEY
  t.after(() => {
    if (saved === undefined) delete process.env.YOUTUBE_DATA_API_KEY
    else process.env.YOUTUBE_DATA_API_KEY = saved
  })
  const replies = [
    { items: [{ snippet: { description: '0:00 絶対零度\n3:15 アルテマ' } }] },
    { items: [{ snippet: { description: 'Concert' } }] },
    {
      items: ['00:00 Hello', '00:00 Intro\n02:32 Song', '00:00 IRIS OUT\n2:32 ののの音々ネ！\n06:02 MC'].map(
        (textDisplay, i) => ({ snippet: { topLevelComment: { id: 'ref' + i, snippet: { textDisplay } } } }),
      ),
    },
  ]
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://www.googleapis.com')
    assert.equal(init.headers['X-Goog-Api-Key'], 'test-key')
    assert.ok(!url.href.includes('test-key'))
    calls.push(url)
    return Response.json(replies.shift())
  })
  delete process.env.YOUTUBE_DATA_API_KEY
  assert.equal((await request('9AmTzWOnS3U')).code, 503)
  process.env.YOUTUBE_DATA_API_KEY = 'test-key'
  assert.equal((await request('unlisted')).code, 404)
  assert.equal((await request('E_DAFCbFGzs', 'POST')).code, 404)
  assert.equal(calls.length, 0)
  const ten = await request('9AmTzWOnS3U')
  assert.equal(ten.code, 200)
  assert.equal(ten.body.source, 'description')
  assert.equal(ten.body.marks.length, 2)
  assert.equal(calls.length, 1)
  const [a, b] = await Promise.all([request('E_DAFCbFGzs'), request('E_DAFCbFGzs')])
  assert.deepEqual(a.body, b.body)
  assert.equal(calls.length, 3)
  assert.equal(calls.at(-1).searchParams.get('textFormat'), 'plainText')
  assert.equal(a.body.source, 'comment')
  assert.equal(a.body.comment, 'ref2')
  assert.equal(a.body.marks.length, 3)
  assert.equal(a.body.marks[1].end, 362)
})
