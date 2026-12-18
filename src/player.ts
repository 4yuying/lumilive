/// <reference types="youtube" />

import { t, locale } from './i18n.ts'
import {
  chapterAt, debut, debutId, debutSingleId, weekend, weekendId, weekendTen, weekendTenId, linkStart, type Chapter,
} from './setlist.ts'
import { configure, showOptions, songHash, type ShowOptions } from './show-options.ts'

export type Show = 'studio' | 'blue' | 'red'
export type StudioTheme = 'rose' | 'night' | 'lilac'
export interface Song extends ShowOptions {
  title: string
  label: string
  id: string
  start: number
  end?: number
  duration?: number
  show: Show
  theme?: StudioTheme
  bpm: number
  portrait?: boolean
  chat?: boolean
  linked?: boolean
  entry?: number
}

export const songs: Song[] = [
  {
    title: 'Princess Viral',
    label: '全身舞台 · LIVE ver.',
    id: '88dUBcRyO8w',
    duration: 249,
    start: 0,
    show: 'blue',
    bpm: 134,
  },
  {
    title: 'YouTube Music Weekend 12.0',
    label: 'IRIS OUT · 16:58',
    id: weekendId,
    duration: 1018.54,
    start: 0,
    show: 'red',
    bpm: weekend[0].bpm,
  },
  {
    title: 'YouTube Music Weekend 10.0',
    label: '絶対零度 · 18:15',
    id: weekendTenId,
    duration: 1095,
    start: 0,
    show: 'red',
    bpm: weekendTen[0].bpm,
  },
  {
    title: '音ノ乃のの 3Dお披露目会',
    label: '絶頂讃歌 · 1:24:20',
    id: debutId,
    duration: 5060,
    start: 0,
    show: 'blue',
    bpm: debut[0].bpm,
  },
  {
    title: 'ののの音々ネ！',
    label: '3Dお披露目会 · LIVE ver.',
    id: debutSingleId,
    duration: 208.421,
    start: 0,
    show: 'blue',
    bpm: 137,
  },
  {
    title: '70万人耐久',
    label: 'ひゅるりらぱっぱ · 1:05:08',
    id: 'tIBG9ymUNFU',
    duration: 8415,
    start: 3908,
    show: 'studio',
    theme: 'lilac',
    bpm: 120,
  },
  {
    title: '音ずれの訪れですか？',
    label: '歌枠 · 1:38:59',
    id: 'i9igSuaWcE4',
    duration: 5939,
    start: 0,
    show: 'studio',
    theme: 'rose',
    bpm: 120,
  },
  {
    title: '音ズレの訪れ',
    label: '歌枠リレー · 36:02',
    id: 'Gv52cL0bmTk',
    duration: 2162,
    start: 0,
    show: 'studio',
    theme: 'rose',
    bpm: 120,
  },
  {
    title: '3D で 歌 う',
    label: '歌枠 · 3:09:06',
    id: '2nFCvxTjr-Q',
    duration: 11346,
    start: 0,
    show: 'studio',
    bpm: 120,
  },
  {
    title: '残響散歌',
    label: '歌回近景 · 5:58',
    id: 'qKUB-P6qfAU',
    start: 358,
    end: 552,
    show: 'studio',
    bpm: 171,
  },
  {
    title: '點歌歌回',
    label: '直式歌回',
    id: 'DD882w-CWFI',
    start: 0,
    show: 'studio',
    bpm: 120,
    portrait: true,
    chat: true,
  },
  {
    title: '今宵歌い狂う',
    label: 'きゅうくらりん · 1:39:52',
    id: 'N6iEdW5cpzk',
    duration: 13085,
    start: 5992,
    portrait: true,
    show: 'studio',
    theme: 'night',
    bpm: 120,
  },
]
export const watch = (song: Song, start = song.start) =>
  'https://www.youtube.com/watch?v=' + song.id + (start ? '&t=' + start + 's' : '')

function stream(id: string, portrait: boolean, params: URLSearchParams): Song {
  const known = songs.find((song) => song.id === id)
  const limit = known?.duration ?? 31_536_000
  const start = linkStart(params, limit)
  const end = Number(params.get('end'))
  return {
    title: known?.title ?? 'YouTube 直播',
    label: portrait ? '直式' : '橫式',
    id,
    start,
    end: Number.isSafeInteger(end) && end > start && end <= Math.ceil(limit) ? end : undefined,
    duration: known?.duration,
    bpm: known?.bpm ?? 120,
    show: known?.show ?? 'studio',
    theme: known?.theme,
    chat: true,
    linked: true,
    portrait: known ? !!known.portrait : portrait,
  }
}

// Only pass a validated ID and numeric start time to the official player.
export function liveFromLink(value: string, portrait: boolean) {
  try {
    const source = value.trim()
    const embedded = source.match(/^<iframe\b[^>]*?\ssrc\s*=\s*["']([^"']+)["'][^>]*>\s*<\/iframe>$/i)
    const url = new URL(embedded ? embedded[1].replaceAll('&amp;', '&') : source)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return
    let id: string | null | undefined
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1)
    if (['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      id =
        url.pathname === '/watch'
          ? url.searchParams.get('v')
          : url.pathname.match(/^\/(?:live|embed|shorts)\/([\w-]{11})\/?$/)?.[1]
    }
    if (url.hostname === 'www.youtube-nocookie.com') id = url.pathname.match(/^\/embed\/([\w-]{11})\/?$/)?.[1]
    if (id && /^[\w-]{11}$/.test(id)) return stream(id, portrait, url.searchParams)
  } catch {
    return
  }
}

export function linkedSong(hash: string) {
  const [key, query] = hash.slice(1).split('?')
  const params = new URLSearchParams(query)
  const link = key.match(/^live\/(portrait|landscape)\/([\w-]{11})$/)
  if (link) return configure(stream(link[2], link[1] === 'portrait', params), showOptions(params))
}
function initialSong() {
  const imported = linkedSong(location.hash)
  if (imported) return imported
  const [key, query] = location.hash.slice(1).split('?')
  const params = new URLSearchParams(query)
  const song = songs.find((item) => item.id === key) ?? songs[0]
  return key === song.id && query && song.duration
    ? { ...song, start: linkStart(params, song.duration) }
    : song
}

const playerTitle = (song: Song) =>
  song.linked && !song.duration ? t('YouTube 直播') : t(song.title) + '（YouTube）'

declare global {
  interface Window {
    onYouTubeIframeAPIReady?: () => void
  }
}

// The official iframe handles the video, its attribution and all native interactions.
export class StagePlayer {
  onPlayback?: (playing: boolean) => void
  onStatus?: () => void
  onChapter?: () => void
  onEnded?: () => void
  onUnavailable?: () => void
  state: 'loading' | 'paused' | 'playing' | 'buffering' | 'blocked' | 'ended' | 'error' = 'loading'
  private minimalPreference = true
  get minimal() {
    return this.minimalPreference
  }
  private player?: YT.Player
  private apiScript?: HTMLScriptElement
  private readyTimer?: number
  private captionsDismissed = false
  private ready = false
  private frameWidth = 0
  private frameInset = 0
  private alignmentChecks: number[] = []
  private generation = 0
  private errorCode?: number
  private resume = false
  private played = false
  private presetStart?: 'cued' | 'requested'
  private seekRecovery?: number
  private seekDeadline = 0
  failedSeek?: number
  private pendingSeek?: { target: number; requested: number }
  private start = 0
  // A replay can select the same object. A title edit can replace it
  // without starting a new performance.
  selection = 0
  song = initialSong()
  position = this.song.start
  chapter = chapterAt(this.song.id, this.position)
  // A custom label belongs to the selected chapter. Playing the recording
  // from zero temporarily changes its bounds, not what the listener named.
  private namedChapter = this.chapter
  get displayTitle() {
    return this.song.name &&
      (this.chapter === this.namedChapter ||
        (this.song.end && this.position >= this.song.start && this.position < this.song.end))
      ? this.song.name
      : t(this.track.title)
  }
  get track() {
    return this.chapter ?? this.song
  }
  private host: HTMLElement
  private message: (value: string) => void
  constructor(host: HTMLElement, message: (value: string) => void) {
    this.host = host
    this.message = message
    window.onYouTubeIframeAPIReady = () => this.bind()
    this.embed()
  }

  private connect() {
    // The API script and the iframe can fail independently. Keep the
    // original frame usable if a late onReady arrives before a retry.
    clearTimeout(this.readyTimer)
    const failed = () => {
      if (this.ready || this.state !== 'loading') return
      clearTimeout(this.readyTimer)
      this.apiScript?.remove()
      this.apiScript = undefined
      this.errorCode = undefined
      this.status('error')
    }
    this.readyTimer = window.setTimeout(failed, 12000)
    if (window.YT?.Player) return this.bind()
    if (this.apiScript) return
    const script = document.createElement('script')
    this.apiScript = script
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      if (script === this.apiScript) failed()
    }
    document.head.append(script)
  }

  // Only the built-in recordings with a preset offset get a second try.
  // A shared clip or a manual seek must keep the viewer's chosen bounds.
  private prepareStart(start: number, autoplay: boolean) {
    const preset =
      start > 0 && !this.song.linked && !this.played &&
      songs.some((song) => song.id === this.song.id && song.start === start)
    this.presetStart = preset ? (autoplay ? 'requested' : 'cued') : undefined
  }

  private embed(start = this.song.start) {
    this.seekRecovery = undefined
    this.clearAlignmentChecks()
    this.frameWidth = 0
    this.captionsDismissed = false
    this.start = start
    this.prepareStart(start, this.resume)
    this.pendingSeek = undefined
    const frame = document.createElement('iframe')
    frame.id = 'ytstage'
    frame.title = playerTitle(this.song)
    frame.referrerPolicy = 'strict-origin-when-cross-origin'
    frame.allow =
      'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'
    frame.allowFullscreen = true
    const url = new URL('https://www.youtube.com/embed/' + this.song.id)
    url.search = new URLSearchParams({
      playsinline: '1',
      controls: this.minimal ? '0' : '1',
      disablekb: this.minimal ? '1' : '0',
      fs: this.minimal ? '0' : '1',
      enablejsapi: '1',
      origin: location.origin,
      hl: locale() === 'zh-Hant' ? 'zh-TW' : locale(),
      rel: '0',
    }).toString()
    if (start) url.searchParams.set('start', String(start))
    // A native end parameter remains attached to this iframe after ENDED.
    // Personal lists may continue into another part of the same recording,
    // so keep their bounds on the shared playback clock in sampleTime.
    if (!this.song.linked && this.song.end) url.searchParams.set('end', String(this.song.end))
    frame.src = url.href
    this.host.replaceChildren(frame)
    this.connect()
  }

  private status(state: StagePlayer['state']) {
    if (state === 'paused' || state === 'ended' || state === 'blocked') this.seekRecovery = undefined
    if (this.state === state) return
    // Replay from the native iframe can go straight back to buffering.
    if (this.state === 'ended' && (state === 'buffering' || state === 'playing')) this.selection++
    if (state === 'paused' && this.state === 'buffering' && this.presetStart) this.presetStart = 'cued'
    this.state = state
    // Leave native input available when the API cannot drive playback.
    const frame = this.host.querySelector('iframe')
    if (frame) {
      const venueControls = this.minimal && this.ready && state !== 'blocked' && state !== 'error'
      frame.style.pointerEvents = venueControls ? 'none' : ''
      if (venueControls) frame.tabIndex = -1
      else frame.removeAttribute('tabindex')
    }
    if (state === 'playing' || state === 'paused') this.settleAlignment()
    if (state === 'playing') {
      this.played = true
      this.presetStart = undefined
    }
    // A tap on YouTube's own play button bypasses toggle().
    if (state === 'buffering' && this.presetStart) this.presetStart = 'requested'
    this.onStatus?.()
    this.onPlayback?.(state === 'playing')
    if (state === 'ended' && this.played) {
      this.played = false
      queueMicrotask(() => {
        if (this.state === 'ended') this.onEnded?.()
        // Give an adjacent excerpt a chance to take over the playing
        // recording before pausing it. A native ENDED needs no pause.
        if (this.state === 'ended' && this.player?.getPlayerState() === YT.PlayerState.PLAYING)
          this.player.pauseVideo()
      })
    }
  }

  private dismissCaptions(target: YT.Player) {
    // Captions can load after playback starts. Leave native controls to
    // the viewer and tolerate players without this optional module API.
    if (!this.minimal || this.captionsDismissed) return
    const api = target as YT.Player & {
      unloadModule?: (name: string) => void
    }
    if (!api?.unloadModule) return
    this.captionsDismissed = true
    api.unloadModule('captions')
  }

  // Keep the native player dimensions in sync with the stage across
  // rotations. Never reload the iframe or seek just to change its size.
  resize(width: number, height: number, inset = this.frameInset) {
    // A large increase in width (e.g. closing a menu) can clamp the
    // frame's scroll position. Small camera steps keep it intact.
    const align = inset > 0 && (inset !== this.frameInset || width - this.frameWidth >= inset)
    if (!inset && this.frameInset) this.clearAlignmentChecks()
    this.frameInset = inset
    if (!this.ready || !width || !height) return
    this.player?.setSize?.(width, height)
    this.frameWidth = width
    if (align) {
      this.alignPlayer(width, inset)
      this.settleAlignment()
    }
  }

  private clearAlignmentChecks() {
    for (const timer of this.alignmentChecks) clearTimeout(timer)
    this.alignmentChecks = []
  }

  // YouTube's mobile stylesheet can add side padding after onReady, or
  // restore it as controls appear. That shifts only the video. Neither
  // the iframe nor its fixed controls resize, so ResizeObserver won't fire.
  private settleAlignment() {
    this.clearAlignmentChecks()
    if (!this.ready || !this.frameInset) return
    // The child is cross-origin. Revisit its anchor briefly while it
    // settles, using the current size even if the camera has moved.
    this.alignmentChecks = [120, 600, 1500, 3200].map((delay) =>
      window.setTimeout(() => this.alignPlayer(this.frameWidth, this.frameInset), delay),
    )
  }

  // With viewport-fit=cover, iOS also gives the centred YouTube document
  // the phone's side insets. Navigate to the player within that document
  // so the browser scrolls past its padding without cropping the video.
  private alignPlayer(width: number, inset: number) {
    const frame = this.host.querySelector('iframe')
    if (!frame?.contentWindow || !width || !inset) return
    const webkit = CSS.supports('-webkit-touch-callout: none') || CSS.supports('-webkit-hyphens: none')
    const { style } = frame
    const originalWidth = style.width
    const measure = (size: number) => {
      style.width = size + 'px'
      void frame.offsetWidth
    }
    try {
      // WebKit skips horizontal anchor scrolling if 32px are already
      // visible. Resolve the anchor at a narrow width, then restore layout
      // in steps smaller than the trailing padding, all before paint.
      if (webkit) measure(16)
      frame.contentWindow.location.replace(frame.src + '#player')
      if (!webkit) return
      const step = Math.max(16, Math.floor(inset) - 2)
      for (let size = 16 + step; size < width; size += step) measure(size)
    } catch (error) {
      // A browser that disallows frame navigation can still play inline.
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error
    } finally {
      if (webkit) style.width = originalWidth
    }
  }

  private bind() {
    if (this.player) return
    this.apiScript = undefined
    const generation = this.generation
    this.player = new YT.Player('ytstage', {
      events: {
        onReady: (event) => {
          if (generation !== this.generation) return
          clearTimeout(this.readyTimer)
          this.ready = true
          this.resize(this.host.clientWidth, this.host.clientHeight)
          if (this.start > 0) this.expectPosition(this.start)
          this.status('paused')
          if (this.resume) {
            this.resume = false
            event.target.playVideo()
          }
        },
        onApiChange: ({ target }) => {
          if (generation === this.generation && this.state === 'playing') this.dismissCaptions(target)
        },
        onStateChange: ({ data, target }) => {
          if (generation !== this.generation || !this.ready) return
          if (data === YT.PlayerState.PLAYING) {
            this.status('playing')
            this.dismissCaptions(target)
          } else if (data === YT.PlayerState.ENDED) this.status('ended')
          else if (data === YT.PlayerState.BUFFERING) this.status('buffering')
          else if (data === YT.PlayerState.PAUSED || data === YT.PlayerState.CUED) {
            if (this.state !== 'ended' || data === YT.PlayerState.CUED) this.status('paused')
          }
        },
        onAutoplayBlocked: () => {
          if (generation !== this.generation) return
          if (this.presetStart) this.presetStart = 'cued'
          this.status('blocked')
          this.message(t('請再按一次左下角的播放鍵。'))
        },
        onError: (e) => {
          if (generation !== this.generation || this.state === 'error') return
          if (e.data === 5 && this.seekRecovery !== undefined) return this.recoverSeek(this.seekRecovery)
          this.seekRecovery = undefined
          if (e.data === 5 && this.presetStart === 'requested') {
            // Retry without start/end before continuous playback can skip
            // this song. A zero start cannot trigger another automatic retry.
            this.message(t('指定時間無法播放，改從影片開頭播放。'))
            this.playFromBeginning()
            return
          }
          this.errorCode = e.data
          this.status('error')
          console.warn('YT error', e.data)
          this.message(
            t(
              e.data === 5
                ? '播放中斷，請重試或點 YouTube 接著看。'
                : '播放受限，請點左下角的 YouTube 連結。',
            ),
          )
          if ([5, 100, 101, 150].includes(e.data)) this.onUnavailable?.()
        },
      },
    })
  }

  toggle() {
    if (this.state === 'error') {
      this.resume = true
      this.rebuild(Math.max(this.lowerBound, Math.floor(this.position)))
      return
    }
    if (!this.ready || !this.player) return
    if (this.state === 'playing' || this.state === 'buffering') {
      if (this.presetStart) this.presetStart = 'cued'
      this.player.pauseVideo()
    } else if (this.state === 'ended') {
      this.selection++
      this.load()
    } else {
      if (this.presetStart) this.presetStart = 'requested'
      this.player.playVideo()
    }
  }

  get canStartOver() {
    return this.state === 'error' && this.errorCode === 5 && this.position >= 1
  }

  get failureLabel() {
    if (this.state !== 'error') return ''
    if (this.errorCode === 5) return t('播放中斷')
    if (this.errorCode === 101 || this.errorCode === 150) return t('嵌入受限')
    return t('無法播放')
  }

  startOver() {
    if (!this.canStartOver) return
    this.playFromBeginning()
  }

  // Change only this viewing. The playlist and original link keep their bounds.
  private playFromBeginning() {
    this.selection++
    this.song = { ...this.song, start: 0, end: undefined }
    this.setPosition(0)
    // Keep the player the viewer started. WebKit can block playback in a
    // replacement iframe, even after a tap in the original one.
    if (this.ready && this.player && this.state !== 'error') {
      this.load()
      return
    }
    // An explicit restart can still replace a failed or unready player.
    this.played = false
    this.resume = true
    this.rebuild(0)
  }

  // YouTube reads controls when it creates the iframe. Only an explicit
  // mode change should replace a working player, never a resize or a pause.
  setMinimal(enabled: boolean) {
    const previous = this.minimal
    this.minimalPreference = enabled
    if (previous === enabled) return
    let start = this.start
    if (this.ready && this.player) {
      // During seekTo the old iframe can still report the previous chapter.
      const current = this.pendingSeek?.target ?? this.player.getCurrentTime()
      start = this.state === 'ended' ? this.song.start : Math.floor(current > 0 ? current : this.position)
      this.resume = this.state === 'playing' || this.state === 'buffering'
    }
    this.rebuild(start)
  }

  private rebuild(start: number) {
    this.generation++
    this.ready = false
    this.status('loading')
    this.player?.destroy()
    this.player = undefined
    this.embed(start)
  }

  private load() {
    this.captionsDismissed = false
    this.played = false
    this.prepareStart(this.song.start, true)
    this.status('loading')
    this.expectPosition(this.song.start)
    this.player!.loadVideoById({
      videoId: this.song.id,
      startSeconds: this.song.start || undefined,
      endSeconds: this.song.linked ? undefined : this.song.end,
    })
  }

  private updateLink(start: number) {
    // A bare ID opens the preset song, which can be hours into a recording.
    const fromZero = start === 0 && !this.song.linked &&
      songs.some((song) => song.id === this.song.id && song.duration && song.start > 0)
    const hash = songHash(this.song, start)
    history.replaceState(history.state, '', fromZero ? hash + '?t=0' : hash)
  }

  // Visual edits to the current entry leave the iframe, timeline and audio intact.
  restyle(song: Song) {
    if (!song.linked || this.song.entry !== song.entry || this.song.id !== song.id) return
    const bookmark = songHash(song)
    this.song = { ...song, start: this.song.start, end: this.song.end }
    this.namedChapter = chapterAt(song.id, song.start)
    history.replaceState(history.state, '', bookmark)
  }

  change(song: Song) {
    this.failedSeek = this.seekRecovery = undefined
    this.selection++
    const rolling = this.state === 'ended' && this.player?.getPlayerState() === YT.PlayerState.PLAYING
    const reuse =
      this.song.id === song.id &&
      (this.song.entry !== song.entry || this.song.start !== song.start || this.song.end !== song.end) &&
      (rolling || (this.played && (this.state === 'playing' || this.state === 'paused')))
    const adjacent = rolling && this.song.end === song.start
    this.song = song
    this.resume = false
    this.played = false
    this.position = song.start
    this.chapter = chapterAt(song.id, song.start)
    this.namedChapter = this.chapter
    this.litTime = this.chapter ? song.start - this.chapter.start : null
    this.updateLink(song.start)
    if (this.ready && this.player) {
      this.player.getIframe().title = playerTitle(song)
      if (reuse) {
        // Keep the buffered recording when two queue entries point into
        // the same show. sampleTime enforces the new end after seekTo.
        const continuing = rolling || this.state === 'playing'
        this.played = continuing
        this.status(continuing ? 'playing' : 'paused')
        if (!adjacent || Math.abs(this.player.getCurrentTime() - song.start) > 0.5) this.seek(song.start)
        if (!continuing && this.state !== 'error') this.player.playVideo()
        this.onStatus?.()
        return
      }
      this.load()
    } else {
      this.resume = true
      this.rebuild(song.start)
    }
  }

  get rate() {
    return (this.ready && this.player?.getPlaybackRate?.()) || 1
  }

  // Only bounded excerpts have a fixed lower bound. A timestamped link
  // into the full concert still allows the audience to rewind to the start.
  get lowerBound() {
    return this.song.end ? this.song.start : 0
  }

  get upperBound() {
    const duration = this.ready ? this.player?.getDuration?.() : 0
    return this.song.end ?? (duration && Number.isFinite(duration) ? duration : (this.song.duration ?? 0))
  }

  seek(seconds: number) {
    if (!this.ready || !this.player || this.state === 'error' || !Number.isFinite(seconds)) return
    this.presetStart = undefined
    const target = Math.max(this.lowerBound, Math.min(seconds, this.upperBound || seconds))
    this.seekRecovery = this.song.id === '88dUBcRyO8w' && !this.song.linked &&
      this.state === 'playing' && target >= 1 && target < this.upperBound ? target : undefined
    if (this.seekRecovery !== undefined) this.seekDeadline = performance.now() + 15000
    if (this.failedSeek !== undefined) {
      this.failedSeek = undefined
      this.onStatus?.()
    }
    if (this.state === 'ended') this.status('paused')
    this.expectPosition(target)
    this.player.seekTo(target, true)
  }

  selectChapter(song: Song, chapter: Chapter) {
    if (
      !this.ready ||
      !this.player ||
      song.id !== this.song.id ||
      song.entry !== this.song.entry ||
      this.state === 'error'
    ) {
      const source = song.id === this.song.id && song.entry === this.song.entry ? this.song : song
      this.change({ ...source, start: chapter.start })
      return
    }
    if (this.chapter === chapter) this.selection++
    this.seek(chapter.start)
    this.updateLink(chapter.start)
    if (this.state !== 'playing') this.player.playVideo()
  }

  private litTime: number | null = this.chapter ? this.position - this.chapter.start : null
  get lightingTime() {
    return this.litTime
  }

  // seekTo crosses the iframe boundary asynchronously. While it is in
  // flight getCurrentTime() may still describe the previous chapter.
  private expectPosition(target: number) {
    this.pendingSeek = { target, requested: performance.now() }
    this.setPosition(target)
  }

  private setPosition(position: number) {
    const previous = this.chapter
    this.position = position
    this.chapter = chapterAt(this.song.id, position)
    this.litTime = Math.max(0, position - this.track.start)
    if (this.chapter !== previous) this.onChapter?.()
  }

  private recoverSeek(target: number) {
    // Replacing the failed frame invalidates late events and clears the retry.
    this.failedSeek = target
    this.message(t('指定時間無法播放，改從影片開頭播放。'))
    this.selection++
    this.setPosition(0)
    this.played = false
    this.resume = true
    this.rebuild(0)
  }

  // Sample once for both light and rhythm. Paused scrubs still change the
  // picture, but only a playing video contributes to the crowd's beat.
  sampleTime() {
    // Some stalled seeks never emit an iframe error.
    if (this.state === 'buffering' && this.seekRecovery !== undefined && performance.now() >= this.seekDeadline) {
      this.recoverSeek(this.seekRecovery)
      return null
    }
    if (!this.ready || !this.player || (this.state !== 'paused' && this.state !== 'playing')) return null
    const state = this.player.getPlayerState()
    if (state === YT.PlayerState.PLAYING || state === YT.PlayerState.PAUSED) {
      const position = this.player.getCurrentTime()
      if (!Number.isFinite(position)) return null
      if (this.pendingSeek) {
        const { target, requested } = this.pendingSeek
        const elapsed = (performance.now() - requested) / 1000
        // A throttled tab may first sample a short clip near its end.
        // Allow only the distance playback could have advanced since seekTo.
        const advance = state === YT.PlayerState.PLAYING ? elapsed * this.rate : 0
        if (elapsed < 2.5 && (position < target - 0.5 || position > target + advance + 0.5)) return null
        this.pendingSeek = undefined
      }
      // YouTube cancels endSeconds after seekTo. Keep the original clip bound.
      if (this.seekRecovery !== undefined && position >= this.seekRecovery + 2)
        this.seekRecovery = undefined
      if (this.song.end && position >= this.song.end && state === YT.PlayerState.PLAYING) {
        this.setPosition(this.song.end)
        this.status('ended')
        return null
      }
      this.setPosition(position)
      if (state === YT.PlayerState.PLAYING) return this.litTime
    }
    return null
  }
}
