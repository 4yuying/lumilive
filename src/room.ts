export type Member = { id: string; seat: number; name: string; color: string }
export type Cheer = 'wave' | 'heart' | 'clap' | 'star'

async function stageKey(id: string) {
  // Send a stable room key instead of an unlisted video ID over public HTTPS.
  if (id === 'hall' || !globalThis.crypto?.subtle) return id
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('LumiLive/' + id))
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

type Event =
  | { type: 'welcome'; id: string; section: string; members: Member[]; seconds: number }
  | { type: 'sync'; sent: number; seconds: number }
  | { type: 'member'; member: Member }
  | { type: 'left'; id: string }
  | { type: 'cheer'; id: string; cheer: Cheer }
  | { type: 'error'; message: string }

export class Room {
  solo = false
  section = ''
  private stage = 'hall'
  private watching: boolean
  private handshake?: ReturnType<typeof setTimeout>
  private lastReply = 0
  connected = false
  members: Member[] = []
  self: Member | null = null
  error: string | null = null
  onChange: () => void = () => {}
  onCheer: (person: Member, cheer: Cheer) => void = () => {}

  private socket: WebSocket | null = null
  private id = ''
  private profile: Pick<Member, 'name' | 'color'> | null = null
  private offset = -performance.now()
  private retry?: ReturnType<typeof setTimeout>
  private sync?: ReturnType<typeof setInterval>
  private delay = 500
  private endpoint: URL

  constructor(
    endpoint = new URL(import.meta.env?.MODE === 'vercel' ? 'api/room' : 'room', document.baseURI),
    watch = true,
  ) {
    this.watching = watch
    this.endpoint = new URL(endpoint)
    if (this.endpoint.protocol === 'http:') this.endpoint.protocol = 'ws:'
    if (this.endpoint.protocol === 'https:') this.endpoint.protocol = 'wss:'
    if (watch) this.connect()
  }

  get nickname() {
    return this.profile?.name ?? ''
  }

  // Only the guest list, join form and occupied seats need a live connection.
  observe(watching: boolean) {
    this.watching = watching
    if (this.solo) return
    if (watching || this.profile) {
      if (!this.socket && !this.retry) this.connect()
    } else if (this.socket || this.retry) {
      this.disconnect()
      this.onChange()
    }
  }

  selectStage(id: string) {
    if (id === this.stage) return
    this.stage = id
    if (this.solo || (!this.socket && !this.retry)) return
    this.disconnect()
    if (this.watching || this.profile) this.connect()
    this.onChange()
  }

  joinLocal(name: string, color: string) {
    const label = name.normalize('NFC').trim().replace(/\s+/gu, ' ')
    if (
      !label ||
      [...label].length > 16 ||
      /[<>\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(name) ||
      !/[\p{L}\p{N}\p{S}\p{P}]/u.test(label) ||
      !/^#[\da-f]{6}$/i.test(color)
    ) {
      this.error = 'Choose a nickname of 1–16 characters.'
      this.onChange()
      return
    }
    this.disconnect()
    this.solo = this.connected = true
    this.id = 'local'
    this.profile = { name: label, color }
    this.error = null
    this.receive({ type: 'member', member: { id: this.id, seat: 1, name: label, color } })
  }

  get seconds() {
    return (performance.now() + this.offset) / 1000
  }

  join(name: string, color: string) {
    if (this.solo) return this.joinLocal(name, color)
    this.error = null
    this.profile = { name, color }
    if (!this.socket && !this.retry) this.connect()
    this.send({ type: 'join', name, color })
  }

  setColor(color: string) {
    if (!this.profile || this.profile.color === color) return
    if (this.solo && this.self && /^#[\da-f]{6}$/i.test(color)) {
      this.receive({ type: 'member', member: { ...this.self, color } })
    } else this.join(this.profile.name, color)
  }

  cheer(cheer: Cheer) {
    if (this.solo && this.self) return this.onCheer(this.self, cheer)
    if (this.self) this.send({ type: 'cheer', cheer })
  }

  leave() {
    this.profile = null
    this.error = null
    if (this.solo) {
      this.solo = false
      this.disconnect()
      this.onChange()
    } else {
      this.send({ type: 'leave' })
      if (!this.watching) this.observe(false)
    }
  }

  destroy() {
    this.profile = null
    this.solo = this.watching = false
    this.disconnect()
  }

  private disconnect() {
    clearTimeout(this.retry)
    clearTimeout(this.handshake)
    clearInterval(this.sync)
    this.retry = undefined
    const socket = this.socket
    this.socket = null
    this.connected = false
    this.section = ''
    this.self = null
    this.members = []
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close()
  }

  private send(message: object) {
    if (this.connected && this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message))
    }
  }

  private connect() {
    this.retry = undefined
    const socket = new WebSocket(this.endpoint)
    this.socket = socket
    this.handshake = setTimeout(() => socket.close(), 13000)
    socket.onopen = async () => {
      const stage = await stageKey(this.stage)
      if (socket === this.socket && socket.readyState === WebSocket.OPEN)
        socket.send(JSON.stringify({ type: 'watch', stage }))
    }
    socket.onmessage = ({ data }) => {
      if (socket === this.socket) this.receive(JSON.parse(data))
    }
    socket.onclose = ({ code }) => {
      if (socket !== this.socket) return
      this.disconnect()
      if (code === 1009) {
        // Don't replay an oversized profile on every reconnect.
        this.profile = null
        this.error = 'Choose a nickname of 1–16 characters.'
      }
      if (this.watching || this.profile)
        this.retry = setTimeout(() => this.connect(), this.delay + Math.random() * 200)
      this.delay = Math.min(this.delay * 2, 10000)
      this.onChange()
    }
  }

  private receive(event: Event) {
    switch (event.type) {
      case 'welcome': {
        clearTimeout(this.handshake)
        this.id = event.id
        this.section = event.section
        this.connected = true
        this.delay = 500
        this.members = event.members
        this.offset = event.seconds * 1000 - performance.now()
        this.lastReply = performance.now()
        const sync = () => {
          if (performance.now() - this.lastReply > 55000) this.socket?.close()
          else this.send({ type: 'sync', sent: performance.now() })
        }
        sync()
        this.sync = setInterval(sync, 20000)
        if (this.profile) this.join(this.profile.name, this.profile.color)
        break
      }
      case 'sync': {
        // The server sampled its clock approximately halfway through the round trip.
        const now = performance.now()
        this.lastReply = now
        if (now - event.sent < 1000) this.offset = event.seconds * 1000 - (now + event.sent) / 2
        return
      }
      case 'member':
        this.members = this.members.filter((person) => person.id !== event.member.id)
        this.members.push(event.member)
        if (event.member.id === this.id) {
          this.self = event.member
          // An older acknowledgement can arrive while a newer colour is
          // in flight. Deduplicate requests against the latest choice.
          const color = this.solo ? event.member.color : this.profile?.color ?? event.member.color
          this.profile = { name: event.member.name, color }
          this.error = null
        }
        break
      case 'left':
        this.members = this.members.filter((person) => person.id !== event.id)
        if (event.id === this.id) this.self = null
        break
      case 'cheer': {
        const member = this.members.find((person) => person.id === event.id)
        if (member) this.onCheer(member, event.cheer)
        return
      }
      case 'error':
        this.error = event.message
        this.profile = this.self
        // The viewer may have closed the join form while waiting for this reply.
        if (!this.watching && !this.profile) this.disconnect()
        break
    }
    this.members.sort((a, b) => a.seat - b.seat)
    this.onChange()
  }
}
