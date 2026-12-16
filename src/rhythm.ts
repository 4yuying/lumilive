import { locale, t } from './i18n'
import { BeatDetector } from './tempo'

type Track = { bpm: number }

const messages = {
  'zh-Hant': {
    mic: '麥克風跟拍',
    tap: '點 4 下打拍子',
    reset: '重設',
    auto: '預設',
    manual: '手動',
    synced: '跟拍中',
    hint: '用喇叭播放時可開啟麥克風，僅在本機分析，不儲存或上傳。戴耳機時可手動打拍。',
    pending: '等待麥克風權限',
    waiting: '偵測中',
    failed: '無法使用麥克風，可改用手動打拍。',
  },
  ja: {
    mic: 'マイクでテンポ検出',
    tap: '4 回タップ',
    reset: 'リセット',
    auto: '標準',
    manual: '手動',
    synced: '同期中',
    hint: 'スピーカーの音を端末内で分析します。録音や送信はしません。イヤホンの場合はタップで設定できます。',
    pending: 'マイクの許可待ち',
    waiting: '検出中',
    failed: 'マイクを使用できません。タップで設定できます。',
  },
  en: {
    mic: 'Follow beat with mic',
    tap: 'Tap 4 beats',
    reset: 'Reset',
    auto: 'Preset',
    manual: 'Manual',
    synced: 'Listening',
    hint: 'Use speakers for mic sync. Audio stays on this device and is never saved. With headphones, tap along instead.',
    pending: 'Waiting for mic permission',
    waiting: 'Detecting',
    failed: 'Mic unavailable. Tap along to set the tempo.',
  },
  ko: {
    mic: '마이크로 박자 감지',
    tap: '박자에 맞춰 4번 탭',
    reset: '초기화',
    auto: '기본',
    manual: '수동',
    synced: '동기화 중',
    hint: '스피커 소리를 이 기기에서만 분석하며 저장하거나 전송하지 않습니다. 이어폰 사용 시 직접 박자를 탭하세요.',
    pending: '마이크 권한 대기 중',
    waiting: '감지 중',
    failed: '마이크를 사용할 수 없습니다. 탭으로 박자를 맞춰 주세요.',
  },
}

// The only audio input is a microphone explicitly enabled by the visitor.
// No connection to the output, YouTube iframe, room or storage is made.
export class Rhythm {
  private stream?: MediaStream
  private context?: AudioContext
  private analyser?: AnalyserNode
  private spectrum = new Uint8Array(1024)
  private detector: BeatDetector
  private detected: number | null = null
  // The last tempo the microphone locked on to for this track. Brief gaps in
  // detection keep it, so the stage effects don't switch with them.
  private heard: number | null = null
  private taps: number[] = []
  private manual: number | null = null
  private lastTap = 0
  private indicator?: HTMLElement
  private button = document.querySelector<HTMLButtonElement>('#follow')
  private state: 'off' | 'pending' | 'on' | 'failed' = 'off'
  private raf = 0
  private phase = 0
  private pace: number
  private videoBeat: number | null = null

  constructor(private song: Track) {
    this.detector = new BeatDetector(song.bpm)
    this.pace = song.bpm
    document.addEventListener('visibilitychange', this.visibility)
    window.addEventListener('pagehide', this.stop)
  }

  private get bpm() {
    return this.manual ?? this.detected ?? this.song.bpm
  }

  /** A tempo this viewer measured for the current track, by tapping or with the microphone. */
  get measured() {
    return this.manual ?? this.heard
  }

  untilBeat(beats: number, minimumMs = 180) {
    const period = 60000 / Math.max(60, this.manual ?? this.detected ?? this.pace)
    const position = this.fraction ?? this.phase
    let wait = (Math.round(position) + beats - position) * period
    if (wait < minimumMs) wait += period
    return wait
  }

  // Compare times from the same clock. The audio context can have a
  // completely different start time from the browser or the video.
  get fraction() {
    if (this.manual) return ((performance.now() - this.lastTap) * this.manual) / 60000
    const anchor = this.detector.beatTime
    if (!this.context || !this.detected || anchor === null) return this.videoBeat
    return ((this.context.currentTime - anchor) * this.detected) / 60
  }

  get accent() {
    if (this.manual) {
      const beat = this.fraction!
      return Math.exp(-Math.abs(beat - Math.round(beat)) * 12)
    }
    return this.state === 'on' ? this.detector.accent : 0
  }

  /** The accent comes from the microphone, not from a tapped tempo. */
  get listening() {
    return !this.manual && this.state === 'on'
  }

  // Integrate changes in tempo. Multiplying the full playhead by a new BPM
  // would jump every spectator's arms when a fresh estimate comes in.
  advance(song: Track, dt: number, playbackSeconds: number | null, playbackRate: number) {
    if (song !== this.song) {
      this.song = song
      this.manual = null
      this.taps = []
      this.detector = new BeatDetector(song.bpm)
      this.detected = null
      this.heard = null
      this.refresh()
    }
    // Preset tracks use the public playback clock. A measured tempo is
    // already in wall time, even when the player runs at a different speed.
    this.videoBeat = playbackSeconds === null ? null : (playbackSeconds * song.bpm) / 60
    const speed = this.manual || this.detected ? 1 : playbackSeconds === null ? 0.62 : playbackRate
    this.pace += (this.bpm * speed - this.pace) * (1 - Math.exp(-dt * 4))
    this.phase += (this.pace * dt) / 60
    if (this.manual || this.state === 'on') {
      const strength = this.accent.toFixed(2)
      this.button?.style.setProperty('--kick', strength)
      if (this.indicator?.isConnected) this.indicator.style.setProperty('--accent', strength)
    }
    return this.phase
  }

  private sample = () => {
    if (!this.context || !this.analyser) return
    this.analyser.getByteFrequencyData(this.spectrum)
    const next = this.detector.sample(this.context.currentTime, this.spectrum, this.context.sampleRate)
    if (next !== this.detected) {
      this.detected = next
      if (next) this.heard = next
      this.refresh()
    }
    this.raf = requestAnimationFrame(this.sample)
  }

  private async enable() {
    this.stop()
    this.manual = null
    this.taps = []
    this.state = 'pending'
    this.refresh()
    let context: AudioContext | undefined
    try {
      context = this.context = new AudioContext()
      await context.resume()
      if (this.context !== context) return
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      })
      if (this.context !== context) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      stream.getAudioTracks()[0].addEventListener('ended', this.stop)
      const input = context.createMediaStreamSource(stream)
      const analyser = (this.analyser = context.createAnalyser())
      analyser.fftSize = 2048
      analyser.smoothingTimeConstant = 0.18
      input.connect(analyser)
      this.detector = new BeatDetector(this.song.bpm)
      this.state = 'on'
      this.refresh()
      this.sample()
    } catch {
      if (this.context !== context) return
      this.stop()
      this.state = 'failed'
      this.refresh()
    }
  }

  private visibility = () => {
    if (document.hidden) this.stop()
  }

  private stop = () => {
    cancelAnimationFrame(this.raf)
    this.stream?.getTracks().forEach((t) => {
      t.removeEventListener('ended', this.stop)
      t.stop()
    })
    this.stream = undefined
    this.analyser = undefined
    void this.context?.close()
    this.context = undefined
    this.detector.reset()
    this.state = 'off'
    this.detected = null
    this.heard = null
    this.refresh()
  }

  private tap = () => {
    if (this.state !== 'off') this.stop()
    const now = performance.now()
    const last = this.taps.at(-1)
    if (last && now - last < 260) return
    if (last && now - last > 1050) this.taps = []
    this.taps.push(now)
    if (this.taps.length > 7) this.taps.shift()
    if (this.taps.length >= 4) {
      const intervals = this.taps
        .slice(1)
        .map((t, i) => t - this.taps[i])
        .sort((a, b) => a - b)
      const middle = intervals[Math.floor(intervals.length / 2)]
      this.manual = Math.round(60000 / middle)
      this.lastTap = now
    }
    this.refresh()
  }

  mount(host: HTMLElement) {
    const t = messages[locale()]
    host.innerHTML = `
      <label class="line">${t.mic}<input type="checkbox" id="mic" class="switch" aria-describedby="rhythm-hint"></label>
      <div class="beat-line"><output id="tempo"></output><span id="beat-meter" aria-hidden="true"></span><small id="mode" role="status"></small></div>
      <div class="beat-line"><button id="tap-tempo" type="button"></button><button id="reset-tempo" type="button">${t.reset}</button></div>
      <p id="rhythm-hint">${t.hint}</p>`
    this.indicator = host.querySelector<HTMLElement>('#beat-meter')!
    host.querySelector<HTMLInputElement>('#mic')!.onchange = (e) => {
      if ((e.target as HTMLInputElement).checked) void this.enable()
      else this.stop()
    }
    host.querySelector<HTMLButtonElement>('#tap-tempo')!.onclick = this.tap
    host.querySelector<HTMLButtonElement>('#reset-tempo')!.onclick = () => {
      this.manual = null
      this.taps = []
      this.stop()
    }
    this.refresh()
  }

  updateButton() {
    const button = this.button
    if (!button) return
    const labels = messages[locale()]
    const locked = !!(this.manual || this.detected)
    const listening = this.state === 'on'
    button.classList.toggle('listening', listening)
    button.classList.toggle('locked', locked)
    if (!locked && !listening) button.style.removeProperty('--kick')
    const tempo = Math.round(this.bpm) + ' BPM'
    const mode = this.manual
      ? labels.manual
      : this.detected
        ? labels.synced
        : listening
          ? labels.waiting
          : labels.auto
    button.title = button.ariaLabel = [t('螢光棒顏色與節拍'), mode, tempo].join(' · ')
    button.querySelector('span')!.textContent = locked ? tempo : t('節拍')
  }

  private refresh() {
    this.updateButton()
    const host = document.querySelector('#rhythm')
    if (!host?.querySelector('#mic')) return
    const mic = host.querySelector<HTMLInputElement>('#mic')!
    const t = messages[locale()]
    mic.checked = this.state === 'on' || this.state === 'pending'
    if (this.indicator) this.indicator.hidden = this.state !== 'on' && !this.manual
    host.querySelector('#tempo')!.textContent = Math.round(this.bpm) + ' BPM'
    host.querySelector('#mode')!.textContent =
      this.state === 'pending'
        ? t.pending
        : this.manual
          ? t.manual
          : this.detected
            ? t.synced
            : mic.checked
              ? t.waiting
              : t.auto
    host.querySelector('#tap-tempo')!.textContent =
      t.tap + (this.taps.length && this.taps.length < 4 ? ' · ' + this.taps.length + '/4' : '')
    host.querySelector('#rhythm-hint')!.textContent = this.state === 'failed' ? t.failed : t.hint
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.visibility)
    window.removeEventListener('pagehide', this.stop)
    this.stop()
  }
}
