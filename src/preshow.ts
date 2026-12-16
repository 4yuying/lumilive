import { t } from './i18n'
import { StageNote } from './stage-note'

const messages = [
  '按住「揮螢光棒」就能連續揮棒。',
  '請友善應援，尊重每一位觀眾。',
  'LumiLive 是非官方粉絲場館。',
]
const preference = 'lumilive.preshow'
const seen = 'lumilive.preshow.seen'
const readingTime = 5500

export class Preshow {
  private note = new StageNote(document.getElementById('preshow')!)
  private timer = 0
  private index = 0
  private remaining = readingTime
  private last = 0
  private finished = false
  private recorded = false
  enabled = true

  constructor() {
    try {
      this.enabled = localStorage.getItem(preference) !== 'off'
      this.finished = sessionStorage.getItem(seen) === 'yes'
    } catch {
      // Storage is optional. The current document still gets one run.
    }
    this.note.node.querySelector('button')!.onclick = () => this.finish()
  }

  setEnabled(enabled: boolean) {
    this.enabled = enabled
    try {
      localStorage.setItem(preference, enabled ? 'on' : 'off')
    } catch {
      // Keep the preference for this visit.
    }
    if (enabled) this.start()
    else this.dispose()
  }

  localize() {
    const node = this.note.node
    node.querySelector('b')!.textContent = t('開演前提醒') + ' · ' + (this.index + 1) + ' / ' + messages.length
    node.querySelector('span')!.textContent = t(messages[this.index])
    node.querySelector('button')!.textContent = t('略過')
  }

  start() {
    if (!this.enabled || this.finished || this.timer) return
    this.localize()
    this.note.show()
    if (this.visible) this.remember()
    this.last = performance.now()
    this.timer = window.setInterval(() => this.tick(), 200)
  }

  private remember() {
    if (this.recorded) return
    this.recorded = true
    try {
      sessionStorage.setItem(seen, 'yes')
    } catch {
      // Skip and playback still dismiss the notices immediately.
    }
  }

  private get visible() {
    const node = this.note.node
    return !document.hidden && node.offsetWidth > 0 && node.style.visibility !== 'hidden'
  }

  private tick() {
    const now = performance.now()
    const elapsed = now - this.last
    this.last = now
    // Time behind a menu or in a background tab doesn't count as reading.
    if (!this.visible) return
    this.remember()
    this.remaining -= Math.min(elapsed, 1000)
    if (this.remaining > 0) return
    if (this.index === messages.length - 1) return this.finish()
    this.index++
    this.remaining = readingTime
    this.localize()
  }

  finish() {
    if (this.finished) return
    this.finished = true
    this.remember()
    this.dispose()
  }

  dispose() {
    clearInterval(this.timer)
    this.timer = 0
    this.note.hide()
  }
}
