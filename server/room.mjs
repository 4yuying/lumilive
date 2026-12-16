import { randomUUID } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'

const seatCount = 240
const cheers = new Set(['wave', 'heart', 'clap', 'star'])
const isColor = (value) => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)

function nickname(text) {
  if (typeof text !== 'string' || /[<>\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(text)) return ''
  const name = text.normalize('NFC').trim().replace(/\s+/gu, ' ')
  return [...name].length <= 16 && /[\p{L}\p{N}\p{S}\p{P}]/u.test(name) ? name : ''
}

export function attachRoom(httpServer, path, hosted = false) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024 })
  const stages = new Map()
  const section = hosted ? randomUUID().slice(0, 4).toUpperCase() : ''
  const started = performance.now()
  const seconds = () => (performance.now() - started) / 1000

  function broadcast(stage, message) {
    const payload = JSON.stringify(message)
    for (const client of stage.clients) {
      if (client.readyState !== WebSocket.OPEN) continue
      if (client.bufferedAmount > 256 * 1024) client.terminate()
      else client.send(payload)
    }
  }

  function connect(socket) {
    const id = randomUUID()
    const send = (message) => socket.send(JSON.stringify(message))
    let stage, member
    const handshake = setTimeout(() => socket.close(1008), 10000)
    handshake.unref()
    let count = 0
    let windowStart = performance.now()

    function leave() {
      if (!member) return
      stage.seats.delete(member.seat)
      member = undefined
      broadcast(stage, { type: 'left', id })
    }

    socket.on('close', () => {
      clearTimeout(handshake)
      if (!stage) return
      stage.clients.delete(socket)
      leave()
      if (!stage.clients.size) stages.delete(stage.key)
    })
    socket.on('error', () => socket.terminate())
    socket.on('pong', () => {
      socket.alive = true
    })
    socket.on('message', (data, binary) => {
      if (socket.readyState !== WebSocket.OPEN) return
      if (performance.now() - windowStart >= 1000) {
        windowStart = performance.now()
        count = 0
      }
      if (++count > 24 || binary) return socket.close(1008)
      let msg
      try {
        msg = JSON.parse(data.toString())
      } catch {
        return socket.close(1007)
      }
      // One immutable show per connection. A change of show leaves the old
      // section before the client can send any reactions to its new section.
      if (!stage) {
        if (
          msg?.type !== 'watch' ||
          typeof msg.stage !== 'string' ||
          !/^(?:hall|[\w-]{11}|[a-f0-9]{64})$/.test(msg.stage)
        )
          return socket.close(1008)
        clearTimeout(handshake)
        stage = stages.get(msg.stage)
        if (!stage) {
          stage = { key: msg.stage, seats: new Map(), clients: new Set() }
          stages.set(stage.key, stage)
        }
        stage.clients.add(socket)
        return send({ type: 'welcome', id, section, members: [...stage.seats.values()], seconds: seconds() })
      }
      const { seats } = stage
      switch (msg?.type) {
        case 'sync':
          if (Number.isFinite(msg.sent)) send({ type: 'sync', sent: msg.sent, seconds: seconds() })
          break
        case 'join': {
          const name = nickname(msg.name)
          if (!name) return send({ type: 'error', message: 'Choose a nickname of 1–16 characters.' })
          if (!isColor(msg.color)) return send({ type: 'error', message: 'Choose a glowstick color.' })
          let seat = member?.seat
          if (!seat) {
            if (seats.size >= seatCount)
              return send({ type: 'error', message: 'All seats are taken. You can still watch.' })
            seat = 1
            while (seats.has(seat)) seat++
          }
          member = { id, seat, name, color: msg.color }
          seats.set(seat, member)
          broadcast(stage, { type: 'member', member })
          break
        }
        case 'leave':
          leave()
          break
        case 'cheer':
          if (member && cheers.has(msg.cheer)) broadcast(stage, { type: 'cheer', id, cheer: msg.cheer })
          break
      }
    })
  }

  httpServer.on('upgrade', (request, socket, head) => {
    if (request.url?.split('?')[0] !== path) return hosted ? socket.destroy() : undefined
    const { origin, host } = request.headers
    if (
      hosted
        ? !host || origin !== `https://${host}`
        : origin && origin !== `http://${host}` && origin !== `https://${host}`
    )
      return socket.destroy()
    hub.handleUpgrade(request, socket, head, connect)
  })

  // Reclaim seats after a lost connection, even if no close frame arrives.
  const heartbeat = setInterval(() => {
    for (const client of hub.clients) {
      if (client.alive === false) client.terminate()
      else {
        client.alive = false
        client.ping()
      }
    }
  }, 15000)
  heartbeat.unref()
  httpServer.once('close', () => {
    clearInterval(heartbeat)
    hub.close()
  })
}

function attach({ httpServer, config }) {
  if (httpServer) attachRoom(httpServer, config.base + 'room')
}

/** @returns {import('vite').Plugin} */
export default function roomPlugin() {
  return { name: 'lumilive-room', configureServer: attach, configurePreviewServer: attach }
}
