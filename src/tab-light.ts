import { detectLight } from './light-sensor'
import { LightDraft } from './light-track'
import { timestamp } from './transport'
import type { StagePlayer } from './player'
import { detectedWash } from './cues'
import type { Venue } from './venue'
import { t } from './i18n'

// Region Capture constrains the user-approved display track to the stage
// rectangle, even as the tab is resized or the sidebar is opened.
type RegionTrack = MediaStreamTrack & { cropTo(target: unknown): Promise<void> }
const crop = (
  window as Window & {
    CropTarget?: { fromElement(element: Element): Promise<unknown> }
  }
).CropTarget

export class TabLight {
  private stream?: MediaStream
  private meter = document.createElement('video')
  private timer = 0
  private serial = 0
  private status: 'off' | 'waiting' | 'on' | 'failed' = 'off'
  private venue: Venue
  private player: StagePlayer
  private save: (value: string) => void
  private currentId: string
  private drafts = new Map<string, LightDraft>()
  private recording = false
  private saved = ''
  readonly supported =
    typeof crop?.fromElement === 'function' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
    window.isSecureContext

  constructor(venue: Venue, player: StagePlayer, save: (value: string) => void) {
    this.venue = venue
    this.player = player
    this.save = save
    this.currentId = player.song.id
    this.meter.muted = true
    this.meter.playsInline = true
    window.addEventListener('pagehide', this.stop)
  }

  switchVideo() {
    if (this.currentId !== this.player.song.id) {
      this.recording = false
      this.saved = ''
      this.venue.screenLight = undefined
      this.currentId = this.player.song.id
    }
    this.render()
  }

  private renderDraft() {
    const host = document.querySelector<HTMLElement>('#light-notes')
    if (!host) return
    const active = this.status === 'on'
    const draft = this.drafts.get(this.currentId)
    const seconds = draft?.seconds ?? 0
    const checkbox = host.querySelector<HTMLInputElement>('#track-lights')!
    const buttons = host.querySelector<HTMLElement>('.beat-line')!
    const length = host.querySelector<HTMLElement>('#light-length')!
    const status = host.querySelector<HTMLElement>('#light-saved')!
    const save = host.querySelector<HTMLButtonElement>('#save-lights')!
    const clear = host.querySelector<HTMLButtonElement>('#clear-lights')!
    host.hidden = this.venue.mood !== 'auto' || (!active && !seconds && !this.saved)
    checkbox.closest('label')!.hidden = !active
    host.querySelector<HTMLElement>('#light-note-hint')!.hidden = !active && !seconds
    checkbox.checked = this.recording
    checkbox.onchange = () => {
      this.recording = checkbox.checked && this.status === 'on'
      if (this.recording) this.saved = ''
      this.renderDraft()
    }
    buttons.hidden = !seconds
    length.hidden = !seconds && !this.recording
    length.textContent = seconds ? t('已記下 {0} 的燈色', timestamp(seconds)) : t('播放影片後開始記下燈色。')
    status.hidden = !this.saved
    status.textContent = t(this.saved)
    clear.onclick = () => {
      this.drafts.delete(this.currentId)
      this.recording = false
      this.saved = ''
      this.renderDraft()
    }
    save.onclick = () => {
      const encoded = this.drafts.get(this.currentId)?.encode(this.player.song.lightTrack)
      if (!encoded) this.saved = '分段過多，請清除暫存後重試。'
      else {
        this.save(encoded)
        this.recording = false
        this.drafts.delete(this.currentId)
        this.saved = '已存入「其他」。點歌名開啟歌單，即可分享。'
      }
      this.renderDraft()
    }
  }

  render() {
    const active = this.status === 'on'
    document.querySelector('#settings')?.classList.toggle('sampling', active)
    const button = document.querySelector<HTMLButtonElement>('#tab-light')
    const hint = document.querySelector<HTMLElement>('#mood-hint')
    if (!button || !hint) return
    this.renderDraft()
    button.hidden = !this.supported || this.venue.mood !== 'auto'
    button.disabled = this.status === 'waiting'
    button.setAttribute('aria-pressed', String(active))
    button.textContent = t(active ? '停止同步燈色' : '同步分頁燈色')
    button.onclick = () => (active ? this.stop() : void this.start())
    hint.textContent = t(
      this.player.song.lightTrack && !active && this.status === 'off'
        ? '自動套用歌單燈色。沒有記錄的片段沿用場館配色。'
        : !this.supported
          ? '此瀏覽器不支援分頁取色。使用場館配色與節奏。'
          : this.status === 'failed'
            ? '未取得畫面。請選擇目前的 LumiLive 分頁。'
            : active
              ? '正在本機同步舞台顏色。停止分享即可恢復場館配色。'
              : '分享目前分頁，讓燈光跟隨畫面。只在本機判色，不錄影、不上傳。',
    )
  }

  private async start() {
    if (!crop || this.status === 'waiting') return
    const ticket = ++this.serial
    this.status = 'waiting'
    this.render()
    try {
      const options = {
        video: { displaySurface: 'browser', frameRate: { ideal: 6, max: 10 } },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
        monitorTypeSurfaces: 'exclude',
      }
      const stream = await navigator.mediaDevices.getDisplayMedia(options)
      if (ticket !== this.serial) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      this.stream = stream
      const track = stream.getVideoTracks()[0] as RegionTrack
      if (track?.getSettings().displaySurface !== 'browser' || !track.cropTo) throw new Error()
      track.addEventListener('ended', this.stop, { once: true })
      // Only a self-capture track can accept this tab's target. Never
      // attach the stream or read any colour before the crop succeeds.
      await track.cropTo(await crop.fromElement(document.querySelector('#screen')!))
      if (ticket !== this.serial) return
      this.meter.srcObject = stream
      await this.meter.play()
      if (ticket !== this.serial) return
      const samples = document.createElement('canvas')
      const ctx = samples.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error()
      this.status = 'on'
      this.render()
      let blanks = 0
      this.timer = window.setInterval(() => {
        if (document.hidden || this.meter.readyState < 2 || track.muted) return
        try {
          const wide = this.meter.videoWidth >= this.meter.videoHeight
          const w = wide ? 40 : 24,
            h = wide ? 24 : 40
          if (samples.width !== w) {
            samples.width = w
            samples.height = h
          }
          ctx.drawImage(this.meter, 0, 0, w, h)
          const light = detectLight(ctx.getImageData(0, 0, w, h).data, w, h)
          ctx.clearRect(0, 0, w, h)
          if (light) {
            this.venue.screenLight = detectedWash(light)
            if (this.recording && this.currentId === this.player.song.id && this.player.state === 'playing') {
              let draft = this.drafts.get(this.currentId)
              if (!draft) {
                draft = new LightDraft()
                this.drafts.set(this.currentId, draft)
              }
              if (draft.sample(this.player.position, light.zones)) this.renderDraft()
            }
            blanks = 0
          } else if (++blanks >= 5) this.venue.screenLight = undefined
        } catch {
          this.fail()
        }
      }, 200)
    } catch {
      if (ticket === this.serial) this.fail()
    }
  }

  private fail() {
    this.stop()
    this.status = 'failed'
    this.render()
  }
  stop = () => {
    this.serial++
    this.recording = false
    window.clearInterval(this.timer)
    for (const track of this.stream?.getTracks() ?? []) {
      track.removeEventListener('ended', this.stop)
      track.stop()
    }
    this.stream = undefined
    this.meter.srcObject = null
    this.venue.screenLight = undefined
    this.status = 'off'
    this.render()
  }
  dispose() {
    this.stop()
    this.drafts.clear()
    window.removeEventListener('pagehide', this.stop)
  }
}
