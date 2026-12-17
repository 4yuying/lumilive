import assert from 'node:assert/strict'
import test from 'node:test'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import hosted from '../api/room.mjs'
import { createServer, preview } from 'vite'
import { Room } from '../src/room.ts'
import roomPlugin from './room.mjs'

async function openRoom(t, mode = 'dev') {
  const listen = { host: '127.0.0.1', port: 0 }
  const options = {
    configFile: false,
    base: '/live/',
    plugins: [roomPlugin()],
    server: listen,
    preview: listen,
    optimizeDeps: { noDiscovery: true },
  }
  const server = mode === 'dev' ? await createServer(options) : await preview(options)
  if (mode === 'dev') await server.listen()
  const url = new URL(`http://127.0.0.1:${server.httpServer.address().port}/live/room`)
  const clients = []
  t.after(async () => {
    for (const client of clients) client.destroy()
    await server.close()
  })
  const connect = (watch = true) => {
    const client = new Room(url, watch)
    clients.push(client)
    return client
  }
  return { connect, httpServer: server.httpServer }
}

for (const mode of ['dev', 'preview']) {
  test(`${mode} shares presence and cheers with spectators and reuses vacated seats`, async (t) => {
    const { connect } = await openRoom(t, mode)
    const guest = connect()
    guest.join('  小星  ✨  ', '#fe56de')
    await t.waitFor(() => assert.equal(guest.self?.seat, 1))
    const watcher = connect()
    const received = []
    watcher.onCheer = (person, cheer) => received.push([person, cheer])
    await t.waitFor(() => assert.deepEqual(watcher.members, [guest.self]))
    assert.equal(watcher.self, null)
    assert.equal(guest.self.name, '小星 ✨')
    assert.ok(Math.abs(watcher.seconds - guest.seconds) < 0.1)
    guest.setColor('#ff0000')
    guest.cheer('clap')
    await t.waitFor(() => assert.equal(received.length, 1))
    assert.deepEqual(received, [[guest.self, 'clap']])
    assert.equal(guest.self.color, '#ff0000')
    assert.equal(guest.self.seat, 1)
    watcher.join('Ada', '#ffffff')
    await t.waitFor(() => assert.equal(watcher.self?.seat, 2))
    guest.leave()
    await t.waitFor(() => assert.deepEqual(watcher.members, [watcher.self]))
    const newcomer = connect()
    newcomer.join('Bee', '#123456')
    await t.waitFor(() => assert.equal(newcomer.self?.seat, 1))
    newcomer.destroy()
    await t.waitFor(() => assert.deepEqual(guest.members, [watcher.self]))
  })
}

test('rejects invalid profiles and restores a valid profile after disconnect', async (t) => {
  const { connect, httpServer } = await openRoom(t)
  let connection
  httpServer.once('upgrade', (_, socket) => {
    connection = socket
  })
  const guest = connect()
  for (const [name, color] of [
    ['<b>', '#ffffff'],
    [' '.repeat(6), '#abcdef'],
    ['★'.repeat(17), '#ffffff'],
    ['Ada', 'invalid'],
  ]) {
    guest.join(name, color)
    await t.waitFor(() => assert.ok(guest.error))
    assert.deepEqual(guest.members, [])
  }
  guest.join('Ada', '#00ffff')
  await t.waitFor(() => assert.ok(guest.self))
  const id = guest.self.id
  connection.destroy()
  await t.waitFor(() => assert.ok(guest.self && guest.self.id !== id))
  assert.equal(guest.self.name, 'Ada')
  assert.equal(guest.self.color, '#00ffff')
  assert.equal(guest.members.length, 1)
})

test('a rejected join releases an unobserved room unless the viewer already has a seat', async (t) => {
  const { connect } = await openRoom(t)
  const guest = connect(false)
  guest.observe(true)
  await t.waitFor(() => assert.ok(guest.connected))
  guest.join('<x>', '#ffffff')
  guest.observe(false)
  await t.waitFor(() => assert.ok(guest.error))
  assert.equal(guest.connected, false)
  assert.equal(guest.nickname, '')

  guest.join('Ada', '#ffffff')
  await t.waitFor(() => assert.ok(guest.self))
  guest.join('<x>', '#ffffff')
  await t.waitFor(() => assert.ok(guest.error))
  assert.ok(guest.connected)
  assert.equal(guest.nickname, 'Ada')
})

test('only shared seats move across videos, keeping shows isolated and reconnecting with the same profile', async (t) => {
  const { connect, httpServer } = await openRoom(t)
  let upgrades = 0
  httpServer.on('upgrade', () => upgrades++)
  const a = connect(false),
    b = connect(false)
  a.selectStage('9AmTzWOnS3U')
  b.selectStage('E_DAFCbFGzs')
  a.joinLocal('local', '#123456')
  a.selectStage('E_DAFCbFGzs')
  assert.equal(a.solo, true)
  assert.equal(a.self.name, 'local')
  assert.equal(upgrades, 0)
  a.leave()
  a.observe(true)
  b.join('Kai', '#223344')
  await t.waitFor(() => assert.deepEqual(a.members, [b.self]))
  assert.equal(a.self, null)
  a.join('幻', '#616161')
  await t.waitFor(() => assert.equal(b.members.length, 2))
  a.observe(false)
  a.selectStage('9AmTzWOnS3U')
  await t.waitFor(() => {
    assert.deepEqual(b.members, [b.self])
    assert.equal(a.self?.seat, 1)
    assert.equal(a.self.name, '幻')
  })
  a.selectStage('E_DAFCbFGzs')
  await t.waitFor(() => assert.deepEqual(b.members, [b.self, a.self]))
  assert.equal(a.self.color, '#616161')
  a.leave()
  assert.equal(a.connected, false)
  await t.waitFor(() => assert.deepEqual(b.members, [b.self]))
})

test('hosted socket accepts only the venue origin and a valid room key', { timeout: 5000 }, async (t) => {
  hosted.listen(0, '127.0.0.1')
  await once(hosted, 'listening')
  const host = '127.0.0.1:' + hosted.address().port
  const clients = []
  t.after(() => {
    for (const client of clients) client.terminate()
    hosted.close()
  })
  function open(origin) {
    const client = new WebSocket('ws://' + host + '/api/room', { origin })
    clients.push(client)
    return client
  }
  for (const origin of ['https://example.com', 'http://' + host, undefined]) {
    const blocked = open(origin)
    await once(blocked, 'error')
  }
  const badKey = open('https://' + host)
  await once(badKey, 'open')
  badKey.send(JSON.stringify({ type: 'watch', stage: 'invalid' }))
  assert.equal((await once(badKey, 'close'))[0], 1008)
  const client = open('https://' + host)
  await once(client, 'open')
  client.send(JSON.stringify({ type: 'watch', stage: '9AmTzWOnS3U' }))
  const event = JSON.parse((await once(client, 'message'))[0].toString())
  assert.equal(event.type, 'welcome')
  assert.match(event.section, /^[A-F0-9]{4}$/u)
  assert.deepEqual(event.members, [])
})
