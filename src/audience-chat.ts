import { t } from './i18n'
import type { Venue } from './venue'
import './audience-chat.css'

export interface Remark {
  id: string
  author: string
  authorId?: string
  text: string
  mine?: boolean
  preview?: boolean
  replay?: { label: string; current: () => boolean }
}
type Speech = { line: Remark; card: HTMLElement; since: number; head?: number; lane: number }

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

// Screen-space type remains legible. The tail follows a projected head in
// the audience, with one lane per neighbour and no pixels over the player.
export class AudienceChat {
  private layer = document.createElement('div')
  private screen = document.querySelector<HTMLElement>('#screen')!
  private footer = document.querySelector<HTMLElement>('footer')!
  private host = document.querySelector<HTMLElement>('#venue')!
  private seen = new Set<string>()
  private active: Speech[] = []
  private queue: Remark[] = []
  private next = 0
  private frame = 0
  private last = 0
  private capacity = 0

  constructor(private venue: Venue | null) {
    this.layer.id = 'audience-chat'
    this.layer.setAttribute('aria-hidden', 'true')
    this.host.append(this.layer)
  }

  show(line: Remark) {
    if (document.hidden) return
    // The local replay cursor handles duplicates and can revisit an earlier cue.
    if (!line.replay) {
      if (this.seen.has(line.id)) return
      this.remember(line.id)
    }
    // Keep a short sample of recent comments, not a backlog of old chat.
    if (line.mine) {
      this.queue.unshift(line)
      this.next = 0
    } else {
      if (this.queue.length >= 3) {
        const previous = this.queue.findIndex((x) => !x.mine && (!line.replay || x.replay))
        if (previous < 0) return
        this.queue.splice(previous, 1)
      }
      this.queue.push(line)
    }
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }

  private remember(id: string) {
    this.seen.add(id)
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value!)
  }
  remove(id?: string, authorId?: string) {
    this.retain((line) => !((id && line.id === id) || (authorId && line.authorId === authorId)))
    if (id) this.remember(id)
  }
  clearReplay() {
    this.retain((line) => !line.replay)
    if (!this.active.length && !this.queue.length) this.next = 0
  }
  private retain(keep: (line: Remark) => boolean) {
    this.queue = this.queue.filter(keep)
    this.active = this.active.filter(({ card, line }) => {
      if (keep(line)) return true
      card.remove()
      return false
    })
  }
  clear() {
    cancelAnimationFrame(this.frame)
    this.frame = this.next = 0
    this.layer.replaceChildren()
    this.active = []
    this.queue = []
    this.seen.clear()
  }
  dispose() {
    this.clear()
    this.layer.remove()
  }
  preview() {
    this.clear()
    const lines = [t('這首好好聽！') + ' 🎶', '🩵 🩵 🩵', t('安可！') + ' ✨']
    for (const [i, text] of lines.entries()) {
      this.show({ id: String(i), author: t('觀眾') + ' 0' + (i + 1), text, preview: true })
    }
  }

  private add(line: Remark, now: number) {
    const card = document.createElement('div')
    card.className = 'remark'
    const speech = document.createElement('div')
    speech.className = 'remark-text'
    const name = document.createElement('strong')
    name.dir = 'auto'
    name.textContent = line.author
    const source = document.createElement('small')
    source.textContent = line.replay?.label ?? (line.preview ? t('預覽') : 'YouTube')
    const message = document.createElement('span')
    message.dir = 'auto'
    message.textContent = line.text
    speech.append(name, source, message)
    card.append(speech)
    card.classList.toggle('mine', !!line.mine)
    this.layer.append(card)
    const lane = [0, 1, 2].find((slot) => !this.active.some((item) => item.lane === slot)) ?? 0
    card.dataset.lane = String(lane)
    this.active.push({ line, card, since: now, lane })
  }

  private draw = (now: number) => {
    this.frame = 0
    if (now - this.last < 32) {
      this.frame = requestAnimationFrame(this.draw)
      return
    }
    this.last = now
    const w = this.host.clientWidth,
      h = this.host.clientHeight
    const bottom = this.footer.offsetHeight ? this.footer.offsetTop - 6 : h - 10
    const top = this.screen.offsetTop + this.screen.offsetHeight + 5
    const wing = this.screen.offsetLeft
    const sides = bottom - top < 62 && wing >= 120
    const oneSide = wing < 205 || this.footer.querySelector('#direct-chat')
    const capacity = sides ? (oneSide ? 1 : 2) : w >= 850 ? 3 : w >= 490 ? 2 : 1
    const available = sides ? wing - (oneSide ? 25 : 84) : (w - 24) / capacity - 10
    const compact = sides ? h < 355 : bottom - top < 92
    if (this.capacity !== capacity) {
      this.capacity = capacity
      while (this.active.length > capacity) this.active.shift()?.card.remove()
      this.active.forEach((item, index) => {
        item.head = undefined
        item.lane = index
        item.card.dataset.lane = String(index)
      })
    }
    this.active = this.active.filter(({ card, since }) => {
      if (now - since < 5150) return true
      card.remove()
      return false
    })
    // A lane may become available between the player pausing and the next chat tick.
    while (this.queue[0]?.replay && !this.queue[0].replay.current()) this.queue.shift()
    if (this.queue.length && now >= this.next && (this.active.length < capacity || this.queue[0].mine)) {
      if (this.active.length >= capacity) this.active.shift()?.card.remove()
      this.add(this.queue.shift()!, now)
      this.next = now + 810
    }
    this.layer.classList.toggle('compact', compact)
    this.layer.style.setProperty('--remark-width', Math.min(228, available) + 'px')
    for (const item of this.active) {
      const { card, since } = item
      const index = item.lane
      card.hidden = !sides && bottom - top < 33
      if (card.hidden) continue
      const width = card.offsetWidth,
        height = card.offsetHeight
      const lane = (w - 24) / capacity
      const left = sides ? (index ? w - wing + 8 : 12) : 12 + index * lane
      const right = sides ? (index ? w - 70 : wing - 8) : left + lane
      const lower = sides ? h * 0.76 : bottom
      const upper = sides ? Math.min(162, lower - height) : top
      const x = (left + right) / 2
      const y = lower - (index % 2 ? 3 : 15)
      const head = this.venue?.crowd.speaker((2 * x) / w - 1, 1 - (2 * y) / h, item.head)
      item.head = head?.index
      const hx = head ? ((head.x + 1) * w) / 2 : x
      const hy = head ? ((1 - head.y) * h) / 2 : y
      const cx = clamp(hx, left + width / 2 + 3, right - width / 2 - 3)
      const cy = clamp(hy - 14, upper + height, lower)
      card.style.transform =
        'translate3d(' + Math.round(cx - width / 2) + 'px,' + Math.round(cy - height) + 'px,0)'
      card.style.setProperty('--tail', clamp(width / 2 + hx - cx, 18, width - 18) + 'px')
      card.classList.toggle('leaving', now - since > 4750)
    }
    if (this.active.length || this.queue.length) this.frame = requestAnimationFrame(this.draw)
  }
}
