import type { AudienceChat } from './audience-chat'
import type { StagePlayer } from './player'
import { locale } from './i18n'
import { firstMessage, readArchives, type Archive, type Message } from './replay-data.ts'

const copy = {
  'zh-Hant': {
    title: '前排留言回放',
    badge: '本機回放',
    load: '載入檔案',
    remove: '移除本場',
    clear: '全部移除',
    follow: '跟著歌單切換留言',
    saved: '已配對 {n} 部影片',
    hint: '選擇有權使用的 JSON、CSV 或 TSV。開啟自動切換可多選，依影片 ID 配對。關閉時只保留本場，換片即移除。檔案只留在此分頁。',
    example: '格式範例',
    watch: '前往 YouTube 看聊天重播（如有）',
    count: '本場 {n} 則留言',
    invalid: '請檢查格式與影片 ID。同一批次每部影片只選一份。多場請開啟自動切換。',
    limit: '每檔 5 MiB、每場 5 萬則。一次最多 15 MiB，分頁上限 10 場、10 萬則。',
  },
  ja: {
    title: '前列のコメント再生',
    badge: 'ローカル再生',
    load: 'ファイルを開く',
    remove: 'この動画を解除',
    clear: 'すべて解除',
    follow: '曲に合わせて切り替える',
    saved: '動画 {n} 本と連携中',
    hint: '使用許可のある JSON、CSV、TSV を選んでください。自動切替で複数選択し、動画 ID と照合できます。オフにすると現在の分だけを動画の切替まで保持します。保存はこのタブ内だけです。',
    example: '形式の例',
    watch: 'YouTube でチャットのリプレイを見る（対応時）',
    count: 'この動画は {n} 件',
    invalid:
      '形式と動画 ID を確認してください。1 動画につき 1 ファイルです。複数の動画には自動切替をオンにしてください。',
    limit: '各ファイル 5 MiB、動画ごとに 5 万件まで。一度に 15 MiB、タブ全体で 10 動画、10 万件まで。',
  },
  en: {
    title: 'Front row chat replay',
    badge: 'Local replay',
    load: 'Open files',
    remove: 'Remove current',
    clear: 'Clear all',
    follow: 'Match chat to each video',
    saved: '{n} videos matched',
    hint: 'Choose authorized JSON, CSV or TSV files. Turn on matching to select multiple files by video ID. Turning it off keeps only this video’s chat until the video changes. Files stay in this tab.',
    example: 'Example format',
    watch: 'Watch chat replay on YouTube if available',
    count: '{n} messages for this video',
    invalid: 'Check the format and IDs. Select one file per video. Enable matching for multiple videos.',
    limit:
      '5 MiB per file, 50,000 lines per video. Up to 15 MiB per batch, 10 videos and 100,000 lines per tab.',
  },
  ko: {
    title: '앞자리 채팅 다시보기',
    badge: '로컬 재생',
    load: '파일 열기',
    remove: '현재 채팅 제거',
    clear: '모두 제거',
    follow: '영상에 맞춰 채팅 전환',
    saved: '영상 {n}개 연결됨',
    hint: '사용 권한이 있는 JSON, CSV, TSV 파일을 선택하세요. 자동 전환을 켜면 여러 파일을 영상 ID로 연결합니다. 끄면 현재 채팅만 남고 영상을 바꾸면 지워집니다. 이 탭에만 저장됩니다.',
    example: '형식 예시',
    watch: 'YouTube에서 채팅 다시보기(제공 시)',
    count: '현재 영상 메시지 {n}개',
    invalid: '형식과 영상 ID를 확인하세요. 영상당 파일 한 개만 선택하세요. 여러 영상은 자동 전환을 켜세요.',
    limit: '파일당 5 MiB, 영상당 5만 개. 한 번에 15 MiB, 탭당 영상 10개, 메시지 10만 개까지.',
  },
}

export class ReplayChat {
  private player: StagePlayer
  private audience: AudienceChat
  private id: string
  private host?: HTMLElement
  private follows = false
  private archive: Archive = new Map()
  private messages: Message[] = []
  private revision = 0
  private timer = 0
  private previous = -Infinity
  private next = 0

  constructor(player: StagePlayer, audience: AudienceChat) {
    this.player = player
    this.audience = audience
    this.id = player.song.id
  }

  mount(host: HTMLElement) {
    this.host = host
    const t = copy[locale()]
    host.innerHTML = `
      <details class="replay-chat">
        <summary>${t.title}</summary>
        <label class="line">${t.follow}<input type="checkbox" id="replay-follow" class="switch" ${this.follows ? 'checked' : ''}></label>
        <p>${t.hint}</p>
        <details><summary>${t.example}</summary><code></code><code></code><p>${t.limit}</p></details>
        <input type="file" id="replay-file" accept=".json,.csv,.tsv,application/json,text/csv,text/tab-separated-values" ${this.follows ? 'multiple' : ''} hidden>
        <div class="beat-line">
          <button type="button" id="replay-load">${t.load}</button>
          <button type="button" id="replay-remove">${t.remove}</button>
          <button type="button" id="replay-clear">${t.clear}</button>
        </div>
        <p id="replay-status" role="status"></p>
        <p><a id="replay-watch" target="_blank" rel="noopener noreferrer">${t.watch} ↗</a></p>
      </details>`
    host.querySelector('code')!.textContent = JSON.stringify({
      videoId: this.id,
      messages: [{ time: 12.5, author: 'Lumi', text: '🩵' }],
    })
    host.querySelectorAll('code')[1].textContent = 'videoId,time,author,text\n' + this.id + ',0:12.5,Lumi,🩵'
    host.querySelector('a')!.href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(this.id)
    const input = host.querySelector<HTMLInputElement>('#replay-file')!
    const follow = host.querySelector<HTMLInputElement>('#replay-follow')!
    follow.onchange = () => {
      this.setFollowing(follow.checked)
      input.multiple = this.follows
    }
    const load = host.querySelector<HTMLButtonElement>('#replay-load')!
    load.onclick = () => input.click()
    input.onchange = () => {
      const files = Array.from(input.files ?? [])
      input.value = ''
      if (files.length) void this.load(files)
    }
    host.querySelector<HTMLButtonElement>('#replay-remove')!.onclick = () => {
      this.archive.delete(this.id)
      this.reset()
      this.refresh()
      load.focus()
    }
    host.querySelector<HTMLButtonElement>('#replay-clear')!.onclick = () => {
      this.archive.clear()
      this.reset()
      this.refresh()
      load.focus()
    }
    this.refresh()
  }

  setFollowing(enabled: boolean) {
    this.follows = enabled
    this.revision++
    if (!enabled) {
      this.archive.clear()
      if (this.messages.length) this.archive.set(this.id, this.messages)
    }
    this.refresh()
  }

  private refresh(error?: 'limit' | 'invalid') {
    if (!this.host?.isConnected) return
    const t = copy[locale()]
    const count = this.messages.length
    this.host.querySelector<HTMLElement>('#replay-remove')!.hidden = !count
    this.host.querySelector<HTMLElement>('#replay-clear')!.hidden = this.archive.size <= (count ? 1 : 0)
    const status = this.host.querySelector<HTMLElement>('#replay-status')!
    status.classList.toggle('error', !!error)
    const parts: string[] = []
    if (error) parts.push(t[error])
    if (count) parts.push(t.count.replace('{n}', count.toLocaleString(locale())))
    if (this.follows && this.archive.size) parts.push(t.saved.replace('{n}', String(this.archive.size)))
    status.textContent = parts.join(' · ')
  }

  async load(file: File | File[]) {
    const revision = ++this.revision
    let archive: Archive
    try {
      archive = await readArchives(
        Array.isArray(file) ? file : [file],
        this.id,
        this.follows ? this.archive : undefined,
      )
    } catch (error) {
      if (revision === this.revision) this.refresh(error instanceof RangeError ? 'limit' : 'invalid')
      return
    }
    if (revision !== this.revision || this.player.song.id !== this.id) return
    this.archive = archive
    if (this.archive.get(this.id) !== this.messages) this.activate()
    this.refresh()
  }

  private activate() {
    this.reset()
    this.messages = this.archive.get(this.id) ?? []
    if (!this.messages.length) return
    this.timer = setInterval(this.tick, 150)
    this.tick()
  }

  private tick = () => {
    if (this.id !== this.player.song.id) return this.switchVideo()
    const { position, state } = this.player
    const playing = state === 'playing'
    const delta = position - this.previous
    // Seek directly to the new position. A small tolerance covers the first
    // player sample arriving just after the requested timestamp.
    if (delta < -0.25 || delta > (playing ? 1 : 0.25)) {
      this.audience.clearReplay()
      this.next = firstMessage(this.messages, position - 0.25)
    }
    this.previous = position
    if (!playing) return

    // The crowd has at most three speech lanes. Drop earlier lines in bursts.
    const first = this.next
    while (this.next < this.messages.length && this.messages[this.next].time <= position) this.next++
    for (let i = Math.max(first, this.next - 3); i < this.next; i++) {
      const { time, author, text } = this.messages[i]
      const active = this.messages
      const current = () => {
        const age = this.player.position - time
        return (
          active === this.messages &&
          this.player.song.id === this.id &&
          this.player.state === 'playing' &&
          age >= 0 &&
          age <= 2
        )
      }
      this.audience.show({
        id: 'replay:' + i,
        author,
        text,
        replay: { current, label: copy[locale()].badge },
      })
    }
  }

  private reset() {
    this.revision++
    clearInterval(this.timer)
    this.messages = []
    this.previous = -Infinity
    this.audience.clearReplay()
  }
  switchVideo() {
    if (this.id === this.player.song.id) return
    if (!this.follows) this.archive.clear()
    this.id = this.player.song.id
    this.activate()
    if (this.host?.isConnected) {
      const open = !!this.host.querySelector('details')?.open
      this.mount(this.host)
      this.host.querySelector('details')!.open = open
    }
  }
  dispose() {
    this.archive.clear()
    this.reset()
    this.host?.replaceChildren()
    this.host = undefined
  }
}
