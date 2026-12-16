import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'

// Match Vite's extensionless import in the Node TypeScript runner.
const hook = registerHooks({
  resolve(path, context, next) {
    return next(path === './i18n' ? './i18n.ts' : path, context)
  },
})
const { ReplayChat } = await import('../src/replay-chat.ts')
hook.deregister()

const id = '88dUBcRyO8w'
const line = (time, text = String(time)) => ({ time, author: 'Lumi', text })
const file = (messages, videoId = id) =>
  new File([JSON.stringify({ videoId, messages })], 'replay.json', { type: 'application/json' })

function setup(t) {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const player = { song: { id, start: 358 }, state: 'paused', position: 358 }
  const seen = [],
    visible = []
  const audience = {
    show(message) {
      seen.push(message)
      visible.push(message.text)
    },
    clearReplay() {
      visible.length = 0
    },
  }
  const replay = new ReplayChat(player, audience)
  t.after(() => replay.dispose())
  function at(position, state = 'playing') {
    Object.assign(player, { position, state })
    t.mock.timers.tick(150)
  }
  return { player, replay, visible, seen, at }
}

test('uses absolute player seconds, sorts messages and suspends the queue while paused or buffering', async (t) => {
  const { replay, seen, visible, at } = setup(t)
  await replay.load(file([line(358.5), line(0), line(358)]))
  assert.deepEqual(visible, [])
  at(358)
  at(358)
  at(358, 'paused')
  assert.equal(seen[0].replay.current(), false)
  at(358, 'buffering')
  assert.equal(seen[0].replay.current(), false)
  at(358.4)
  assert.deepEqual(visible, ['358'])
  at(358.5)
  assert.deepEqual(visible, ['358', '358.5'])
  assert.equal(seen[0].replay.current(), true)
  at(361)
  assert.equal(seen[0].replay.current(), false)
})

test('seeks clear stale bubbles, skip the backlog and allow replay after rewinding', async (t) => {
  const { replay, visible, seen, at } = setup(t)
  await replay.load(file([line(358), line(359), line(400), line(600)]))
  at(358)
  at(600.1)
  assert.deepEqual(visible, ['600'])
  at(358, 'paused')
  assert.deepEqual(visible, [])
  at(358)
  assert.deepEqual(
    seen.map((m) => m.text),
    ['358', '600', '358'],
  )
})

test('keeps the same video across chapter changes and removes the replay on another video', async (t) => {
  const { player, replay, visible, seen, at } = setup(t)
  await replay.load(file([line(358), line(359)]))
  player.song = { id, start: 0 }
  replay.switchVideo()
  at(358)
  assert.deepEqual(visible, ['358'])
  player.song.id = 'qKUB-P6qfAU'
  replay.switchVideo()
  assert.deepEqual(visible, [])
  player.song.id = id
  replay.switchVideo()
  at(359)
  assert.equal(seen.length, 1)
})

test('rejects mismatched, malformed and oversized files without replacing the valid replay', async (t) => {
  const { player, replay, visible, at } = setup(t)
  await replay.load(file([line(358, 'valid')]))
  for (const bad of [
    file([line(358)], 'qKUB-P6qfAU'),
    file([line(358)], [id]),
    file([]),
    file([line(-1)]),
    file([line('358')]),
    file([line(358), null]),
    file([line(358, '  ')]),
    file([line(358, '字'.repeat(201))]),
    file([{ time: 358, author: 7, text: 'hi' }]),
    new File(['bad json'], 'invalid.json'),
  ])
    await replay.load(bad)
  let read = false
  await replay.load({
    size: 5 * 1024 * 1024 + 1,
    text: () => {
      read = true
    },
  })
  assert.equal(read, false)
  at(358)
  assert.deepEqual(visible, ['valid'])
  player.song.id = 'x?token=123'
  replay.switchVideo()
  await replay.load(file([line(358)], player.song.id))
  assert.deepEqual(visible, [])
})

test('late file reads cannot reinstate old comments, even after switching back', async (t) => {
  const { player, replay, seen, at } = setup(t)
  let finish
  const delayed = replay.load({
    size: 100,
    text: () =>
      new Promise((done) => {
        finish = done
      }),
  })
  player.song.id = 'qKUB-P6qfAU'
  replay.switchVideo()
  player.song.id = id
  replay.switchVideo()
  finish(await file([line(358)]).text())
  await delayed
  at(358)
  assert.deepEqual(seen, [])
})

test('limits bursts to three local remarks and ignores author-supplied live flags', async (t) => {
  const { replay, seen, visible, at } = setup(t)
  await replay.load(
    file([
      line(358, 'a'),
      line(358, 'b'),
      line(358, 'c'),
      { ...line(358, '<a>🩵</a>'), mine: true, id: 'live', preview: true },
      line(359),
    ]),
  )
  at(358)
  assert.deepEqual(visible, ['b', 'c', '<a>🩵</a>'])
  assert.ok(seen.every((m) => m.id.startsWith('replay:') && m.replay.label && !m.mine && !m.preview))
  replay.dispose()
  at(359)
  assert.deepEqual(visible, [])
})

const csv = (text) => new File(['\ufeffvideoId,time,author,text\r\n' + text], 'messages.csv')

test('matches authorized replay batches to video IDs and reuses the right lines when returning', async (t) => {
  const { player, replay, visible, seen, at } = setup(t)
  replay.setFollowing(true)
  await replay.load([
    file([line('5:58', 'A')]),
    csv('N6iEdW5cpzk,1:39:52,"Lumi, Jr.","B ""live""!"\r\ntIBG9ymUNFU,3908.25,月,"C\nC"'),
  ])
  at(358)
  assert.deepEqual(visible, ['A'])
  const cue = seen[0]
  player.song.id = 'N6iEdW5cpzk'
  replay.switchVideo()
  assert.equal(cue.replay.current(), false)
  at(5992)
  assert.deepEqual(visible, ['B "live"!'])
  assert.equal(seen.at(-1).author, 'Lumi, Jr.')
  player.song.id = 'tIBG9ymUNFU'
  replay.switchVideo()
  at(3908.25)
  assert.deepEqual(visible, ['C\nC'])
  player.song.id = '9AmTzWOnS3U'
  replay.switchVideo()
  at(358)
  assert.deepEqual(visible, [])
  player.song.id = id
  replay.switchVideo()
  at(358)
  assert.deepEqual(visible, ['A'])
  replay.setFollowing(false)
  player.song.id = 'N6iEdW5cpzk'
  replay.switchVideo()
  at(5992)
  assert.deepEqual(visible, [])
})

test('rejects malformed multi-file batches atomically and accepts tab separated times', async (t) => {
  const { replay, visible, at } = setup(t)
  replay.setFollowing(true)
  await replay.load(
    new File(['videoId\ttime\tauthor\ttext\n' + id + '\t00:05:58.000\t海\tkeep'], 'replay.tsv'),
  )
  const changed = file([line(358, 'wrong')])
  for (const bad of [
    csv('qKUB-P6qfAU,1:60,海,line'),
    csv('qKUB-P6qfAU,1:00,海,"open'),
    csv('qKUB-P6qfAU,1:00,海,no,quotes'),
    file([line(358)]),
    file([line('1:93:00')], 'N6iEdW5cpzk'),
    new File(['invalid'], 'no-header.csv'),
  ])
    await replay.load([changed, bad])
  await replay.load(Array(11).fill(changed))
  at(358)
  assert.deepEqual(visible, ['keep'])
})
