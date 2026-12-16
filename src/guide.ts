import { t } from './i18n'

// A first visit gets three short tips beside the controls they explain. The
// tips never cover the video or take a click. Once the viewer has moved past
// them they stay away, unless the settings ask for them again.
const key = 'lumilive.guide'
const steps = [
  { target: '#transport', text: '按 ▶ 開始演出，點「歌單」可以換歌。' },
  { target: '#cheers', text: '跟著節拍應援，集滿熱度就能點亮舞台。' },
  { target: '.views', text: '點相機換視角，點聲波圖示讓螢光棒跟著節拍。' },
]
// Seconds a tip stays on screen before it steps aside by itself. The first one
// waits for play, or stays briefly when the show is already on.
const linger = [Infinity, 14, 9]
const playingLinger = 8

function seen() {
  try {
    return localStorage.getItem(key) === 'done'
  } catch {
    return false
  }
}

export class Guide {
  private node = document.createElement('div')
  private step = -1
  // Seconds the current tip has been readable, and when that was last counted.
  private shown = 0
  private last = 0
  private counting = false
  private timer = 0
  // The control a tip is about gets an outline, since on phones the tip can
  // sit above another row of the dock.
  private marked: HTMLElement | null = null

  constructor(
    private venue: HTMLElement,
    private playing: () => boolean,
  ) {
    this.node.id = 'guide'
    this.node.setAttribute('role', 'status')
    this.node.hidden = true
    this.node.innerHTML = '<b></b><p></p>'
    venue.append(this.node)
    if (!seen()) this.begin()
  }

  restart() {
    try {
      localStorage.removeItem(key)
    } catch {
      /* The tips still run for this visit. */
    }
    this.begin()
  }

  // The viewer did what this tip asked for.
  done(step: number) {
    if (this.step === step) this.go(step + 1)
  }

  dispose() {
    clearInterval(this.timer)
    this.mark(null)
    this.node.remove()
  }

  private mark(target: HTMLElement | null) {
    if (this.marked === target) return
    this.marked?.classList.remove('guided')
    target?.classList.add('guided')
    this.marked = target
  }

  private hide() {
    this.node.hidden = true
    this.mark(null)
  }

  private begin() {
    clearInterval(this.timer)
    this.timer = window.setInterval(() => this.place(), 250)
    this.go(0)
  }

  private go(step: number) {
    this.step = step
    this.shown = 0
    this.counting = false
    this.last = performance.now()
    if (step < steps.length) this.place()
    else this.finish()
  }

  private finish() {
    clearInterval(this.timer)
    this.hide()
    this.step = -1
    try {
      localStorage.setItem(key, 'done')
    } catch {
      /* Without storage the tips simply return next visit. */
    }
  }

  private place() {
    const step = steps[this.step]
    if (!step) return
    // A tip's time runs only while it is on screen, so one that waits out an
    // open menu, or a sideways phone with no room beside the player, still
    // gets its turn.
    const now = performance.now()
    if (this.counting && !document.hidden) this.shown += Math.min(now - this.last, 1000) / 1000
    this.last = now
    const limit = !this.step && this.playing() ? playingLinger : linger[this.step]
    if (this.shown > limit) return this.go(this.step + 1)
    const node = this.node
    const header = document.querySelector('header')!
    // Step aside while menus, notices or the resting stage own the screen.
    this.counting = !(
      header.hidden ||
      !document.getElementById('panel')!.hidden ||
      document.getElementById('status')!.textContent ||
      this.venue.classList.contains('resting')
    )
    if (!this.counting) {
      this.hide()
      return
    }
    const target = document.querySelector<HTMLElement>(step.target)
    // This stage has no such control, as with the flat fallback.
    if (!target?.offsetWidth) return this.go(this.step + 1)
    // A status region reads out every change, so only real changes are written.
    const count = this.step + 1 + ' / ' + steps.length
    const colorTip = step.target === '#cheers' && !this.venue.classList.contains('flat')
    const text = colorTip ? t('長按「換色」，滑到喜歡的顏色再放開。') + ' ' + t(step.text) : t(step.text)
    const label = node.firstElementChild!
    const line = node.lastElementChild!
    if (label.textContent !== count) label.textContent = count
    if (line.textContent !== text) line.textContent = text
    node.hidden = false
    const room = this.venue.getBoundingClientRect()
    const box = target.getBoundingClientRect()
    const dock = document.querySelector('footer')!.getBoundingClientRect()
    const width = node.offsetWidth
    const height = node.offsetHeight
    const centre = box.left + box.width / 2
    const left = Math.max(room.left + 10, Math.min(centre - width / 2, room.right - 10 - width))
    // Controls moved to the top of a sideways phone get the tip underneath.
    // Everything else gets it above the whole dock, never over its rows.
    const below = box.top + box.height / 2 < room.top + room.height / 2
    const top = below ? box.bottom + 12 : Math.min(box.top, dock.top) - 12 - height
    const player = document.getElementById('ytstage') ?? document.getElementById('screen')!
    const video = player.getBoundingClientRect()
    const covers =
      left < video.right && left + width > video.left && top < video.bottom && top + height > video.top
    const ceiling = below ? room.top : header.getBoundingClientRect().bottom
    if (covers || top < ceiling || top + height > (below ? dock.top : room.bottom)) {
      this.counting = false
      this.hide()
      return
    }
    // On phones the dock has two rows. The arrow only shows where no other
    // control sits between the tip and the one it is about.
    const apart =
      !below &&
      [...document.querySelectorAll<HTMLElement>(steps.map((s) => s.target).join())].some((other) => {
        const r = other.getBoundingClientRect()
        return (
          other !== target &&
          r.left < centre &&
          r.right > centre &&
          r.top >= top + height &&
          r.bottom <= box.top
        )
      })
    this.mark(target)
    node.classList.toggle('below', below)
    node.classList.toggle('apart', apart)
    node.style.left = left - room.left + 'px'
    node.style.top = top - room.top + 'px'
    node.style.setProperty('--arrow', Math.max(18, Math.min(width - 18, centre - left)) + 'px')
  }
}
