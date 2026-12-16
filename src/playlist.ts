import { Check, ChevronUp, Clapperboard, MonitorPlay, Play, Plus, Smartphone, createElement } from 'lucide'
import { t } from './i18n'
import { songs, type Song, type StagePlayer } from './player'
import { chaptersFor, type Chapter } from './setlist'
import { timestamp } from './transport'

import { SongQueue } from './queue'
import { showQueue } from './queue-list'

const groups = [
  ['stage', '舞台影片', Clapperboard],
  ['horizontal', '橫式錄播', MonitorPlay],
  ['vertical', '直式錄播', Smartphone],
  ['other', '其他', Plus],
] as const
type Group = (typeof groups)[number][0]

function category(song: Song): Group {
  if (song.linked) return 'other'
  if (song.show !== 'studio') return 'stage'
  return song.portrait ? 'vertical' : 'horizontal'
}
type PickSong = (song: Song, chapter?: Chapter) => void

function revealPlaying(body: HTMLElement) {
  const show = body.querySelector<HTMLElement>(':scope > .choice.selected')
  if (!show) return
  const active = body.querySelector<HTMLElement>('[aria-current="true"]') ?? show
  // Keep the show title in view when it fits with the current chapter.
  // Deep in a long set, centre the song instead of clipping it at the edge.
  const bottom = active.offsetTop + active.offsetHeight
  if (bottom < body.clientHeight * 0.7 && !body.scrollTop) return
  const fits = bottom - show.offsetTop < body.clientHeight - 8
  body.scrollTop = fits ? show.offsetTop - 2 : active.offsetTop - (body.clientHeight - active.offsetHeight) / 2
}

// Keep a visitor's links in this tab. Never insert supplied markup into the page.
export class Playlist {
  private queue: SongQueue
  private player: StagePlayer
  // Keep the playing song in view when the room for the list changes. A list
  // that fits its shows also grows when a viewer opens chapters, so leave it
  // where they are reading then.
  private room = { width: -1, content: -1 }
  private resize = new ResizeObserver(([entry]) => {
    const body = entry.target as HTMLElement
    const width = entry.contentRect.width
    const browsing = width === this.room.width && body.scrollHeight !== this.room.content
    this.room = { width, content: body.scrollHeight }
    if (!browsing) revealPlaying(body)
  })
  constructor(player: StagePlayer) {
    this.player = player
    this.queue = new SongQueue(() => player.song)
  }
  onSelection() {
    this.queue.save()
  }
  unmount() {
    this.resize.disconnect()
  }
  saveLights(lightTrack: string) {
    const song = this.player.song
    const entry = this.queue.items.find((item) => item.entry === song.entry)
    if (entry) {
      entry.lightTrack = lightTrack
      this.player.restyle(entry)
    } else {
      this.queue.add({ ...song, linked: true, chat: true, lightTrack })
    }
    this.queue.save()
  }
  private entries(group: Group) {
    return songs.filter((song) => category(song) === group)
  }
  // Manual navigation wraps. Only the natural end of the last entry can
  // take a curtain call, even when several entries use the same video.
  get atEnd() {
    const current = this.player.song
    if ((current.linked || this.queue.queued) && this.queue.items.length)
      return current.entry === this.queue.items.at(-1)!.entry
    return current.linked || current.id === songs.at(-1)!.id
  }
  next(skipped: ReadonlySet<string>) {
    const current = this.player.song
    if ((current.linked || this.queue.queued) && this.queue.items.length)
      return this.queue.step(current, 1, skipped)
    const queue = songs
    const index = queue.findIndex((item) => item.id === current.id && item.linked === current.linked)
    for (let step = 1; step <= queue.length; step++) {
      const next = queue[(index + step) % queue.length]
      if (!skipped.has(next.id)) return next
    }
  }
  mount(host: HTMLElement, pick: PickSong, refresh: () => void) {
    const choose: PickSong = (song, chapter) => {
      this.queue.queued = false
      pick(song, chapter)
    }
    const tabs = document.createElement('div')
    tabs.className = 'categories'
    tabs.setAttribute('role', 'group')
    tabs.ariaLabel = t('演出分類')
    const body = document.createElement('div')
    body.id = 'programs'
    host.replaceChildren(tabs, body)
    this.resize.disconnect()
    this.room = { width: -1, content: -1 }
    this.resize.observe(body)
    const current = this.player.song
    const show = (group: Group) => {
      for (const tab of tabs.querySelectorAll('button'))
        tab.setAttribute('aria-pressed', String(tab.dataset.group === group))
      body.replaceChildren()
      if (group === 'other')
        return showQueue(body, this.queue, this.player, choose, refresh, (song, selected) =>
          this.addChapters(song, body, choose, selected),
        )
      this.entries(group).forEach((song, index) => {
        const selected = current.id === song.id && category(current) === group
        const button = document.createElement('button')
        button.className = 'choice'
        button.classList.toggle('selected', selected)
        button.setAttribute('aria-pressed', String(selected))
        const number = document.createElement('em')
        number.textContent = String(index + 1).padStart(2, '0')
        const caption = document.createElement('div')
        const title = document.createElement('strong')
        const detail = document.createElement('small')
        title.textContent = t(song.title)
        detail.textContent = t(song.label)
        caption.append(title, detail)
        button.append(number, caption)
        if (selected) button.append(createElement(Check))
        button.onclick = () => choose(song)
        body.append(button)
        this.addChapters(song, body, choose, selected)
      })
      body.scrollTop = 0
      revealPlaying(body)
    }
    for (const [key, label, icon] of groups) {
      const tab = document.createElement('button')
      tab.dataset.group = key
      tab.ariaLabel = tab.title = t(label)
      tab.setAttribute('aria-controls', 'programs')
      tab.append(createElement(icon), t(label))
      tab.onclick = () => show(key)
      tabs.append(tab)
    }
    show(category(current))
  }

  private addChapters(song: Song, host: HTMLElement, choose: PickSong, selected: boolean) {
    if (song.end) return
    const chapters = chaptersFor(song.id)
    if (!chapters) return
    const list = document.createElement('details')
    list.className = 'chapters'
    list.dataset.video = song.id
    list.open = selected && !song.linked
    if (song.entry) list.dataset.entry = String(song.entry)
    const summary = document.createElement('summary')
    const estimate = song.id === 'i9igSuaWcE4' ? ' · ' + t('約略時間') : ''
    summary.textContent = t('分段播放') + ' · ' + chapters.length + estimate
    summary.append(createElement(ChevronUp))
    list.append(summary)
    for (const chapter of chapters) {
      const row = document.createElement('button')
      row.dataset.chapter = String(chapter.start)
      row.setAttribute('aria-current', String(selected && this.player.chapter === chapter))
      const time = document.createElement('span')
      time.textContent = timestamp(chapter.start)
      row.append(time, t(chapter.title), createElement(Play))
      row.onclick = () => choose(song, chapter)
      list.append(row)
    }
    host.append(list)
  }
}
