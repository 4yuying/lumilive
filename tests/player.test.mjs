import assert from 'node:assert/strict'
import test from 'node:test'
import { StagePlayer, songs } from '../src/player.ts'
import { chapterAt } from '../src/setlist.ts'

function setup(t, hash = '') {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const scripts = []
  const frames = []
  const players = []
  globalThis.window = globalThis
  globalThis.location = { origin: 'http://localhost', hash }
  globalThis.history = {
    replaceState(_, __, hash) {
      location.hash = hash
    },
  }
  globalThis.document = {
    createElement: () => ({ style: {}, remove() {}, removeAttribute(key) { delete this[key] } }),
    head: { append: (script) => scripts.push(script) },
  }
  t.after(() => {
    for (const key of ['window', 'location', 'history', 'document', 'YT', 'onYouTubeIframeAPIReady'])
      delete globalThis[key]
  })
  const host = { querySelector: () => frames.at(-1), replaceChildren: (frame) => frames.push(frame) }
  const open = () => new StagePlayer(host, () => {})
  const start = () => Number(new URL(frames.at(-1).src).searchParams.get('start'))
  function loadApi() {
    window.YT = {
      PlayerState: { PLAYING: 1, PAUSED: 2, BUFFERING: 3 },
      Player: class {
        constructor(id, { events }) {
          players.push(this)
          this.seconds = start()
          this.ready = () => events.onReady({ target: this })
          this.block = () => events.onAutoplayBlocked()
          this.fail = (data) => events.onError({ target: this, data })
          this.buffer = () => events.onStateChange({ data: 3, target: this })
          this.playVideo = () => events.onStateChange({ data: 1, target: this })
        }
        getCurrentTime() {
          return this.seconds
        }
        getPlayerState() {
          return 1
        }
        seekTo(time) {
          this.seconds = time
        }
        pauseVideo() {}
        destroy() {}
      },
    }
    window.onYouTubeIframeAPIReady()
  }
  return { player: open(), open, scripts, players, start, loadApi, frames }
}

test('venue controls release the player when playback is blocked or fails', (t) => {
  const { frames, players, loadApi } = setup(t)
  loadApi()
  const [frame] = frames
  const [api] = players
  api.ready()
  assert.equal(frame.style.pointerEvents, 'none')
  api.block()
  assert.equal(frame.style.pointerEvents, '')
  api.playVideo()
  assert.equal(frame.style.pointerEvents, 'none')
  api.fail(150)
  assert.equal(frame.style.pointerEvents, '')
})

for (const id of ['N6iEdW5cpzk', 'tIBG9ymUNFU']) {
  test(id + ' shares the opening chapter and keeps it when changing controls', (t) => {
    const { player, open, players, start, loadApi } = setup(t, '#' + id)
    assert.ok(player.song.start > 0)
    loadApi()
    players[0].ready()
    player.selectChapter(player.song, chapterAt(id, 0))
    player.sampleTime()
    assert.equal(location.hash, '#' + id + '?t=0')
    player.setMinimal(false)
    assert.equal(start(), 0)
    players[1].ready()
    assert.equal(player.state, 'playing')
    assert.equal(open().position, 0)
  })
}

test('changing controls immediately after a seek uses the request even if the iframe clock is stale', (t) => {
  const { player, players, start, loadApi } = setup(t, '#N6iEdW5cpzk')
  loadApi()
  players[0].ready()
  players[0].seekTo = () => {}
  player.seek(0)
  assert.equal(players[0].getCurrentTime(), 5992)
  player.setMinimal(false)
  assert.equal(start(), 0)
})

test('a late first clock sample can finish a short clip without accepting an old chapter', (t) => {
  const { player, players, loadApi } = setup(t, '#live/landscape/9AmTzWOnS3U?t=10&end=11')
  let now = 0
  t.mock.method(performance, 'now', () => now)
  loadApi()
  const [frame] = players
  frame.ready()
  player.toggle()
  now = 750
  frame.seconds = 152
  player.sampleTime()
  assert.equal(player.position, 10)
  now = 1100
  frame.seconds = 11.1
  player.sampleTime()
  assert.equal(player.position, 11)
  assert.equal(player.state, 'ended')
})

test('a script error allows retry and a stale script cannot fail the new request', (t) => {
  const { player, scripts, players, loadApi, start } = setup(t, '#N6iEdW5cpzk?t=139')
  scripts[0].onerror()
  assert.equal(player.state, 'error')
  assert.equal(player.canStartOver, false)
  player.toggle()
  assert.equal(scripts.length, 2)
  assert.equal(start(), 139)
  scripts[0].onerror()
  assert.equal(player.state, 'loading')
  loadApi()
  players[0].ready()
  t.mock.timers.tick(15000)
  assert.equal(player.state, 'playing')
})

test('a late API callback can still bind the latest selection after a startup timeout', (t) => {
  const { player, scripts, players, loadApi } = setup(t)
  player.change(songs[1])
  assert.equal(scripts.length, 1)
  t.mock.timers.tick(15000)
  assert.equal(player.state, 'error')
  loadApi()
  players[0].ready()
  assert.equal(player.state, 'playing')
  assert.equal(player.song.id, songs[1].id)
})

test('an unresponsive iframe can be replaced without loading the API twice', (t) => {
  const { player, scripts, players, loadApi } = setup(t)
  loadApi()
  t.mock.timers.tick(15000)
  assert.equal(player.state, 'error')
  player.toggle()
  assert.equal(scripts.length, 1)
  players[0].ready()
  assert.equal(player.state, 'loading')
  players[1].ready()
  assert.equal(player.state, 'playing')
})

for (const scenario of ['paused', 'clip', 'restricted', 'advanced']) {
  test('Princess Viral preserves the normal error controls when ' + scenario, (t) => {
    const hash = scenario === 'clip' ? '#live/landscape/88dUBcRyO8w?t=50&end=150' : '#88dUBcRyO8w'
    const { player, players, loadApi } = setup(t, hash)
    loadApi()
    players[0].ready()
    if (scenario !== 'paused') player.toggle()
    player.seek(100)
    if (scenario === 'advanced') {
      player.sampleTime()
      players[0].seconds = 103
      player.sampleTime()
    }
    players[0].fail(scenario === 'restricted' ? 150 : 5)
    assert.equal(player.state, 'error')
    assert.equal(player.failedSeek, undefined)
  })
}

test('a stalled Princess Viral seek restarts once even without an iframe error', (t) => {
  const { player, players, loadApi } = setup(t, '#88dUBcRyO8w')
  let now = 0
  t.mock.method(performance, 'now', () => now)
  loadApi()
  players[0].ready()
  player.toggle()
  player.seek(100)
  players[0].buffer()
  now = 14999
  player.sampleTime()
  assert.equal(players.length, 1)
  now++
  player.sampleTime()
  assert.equal(player.failedSeek, 100)
  players[1].ready()
  assert.equal(player.position, 0)
  assert.equal(player.state, 'playing')
  players[1].fail(5)
  assert.equal(player.state, 'error')
})
