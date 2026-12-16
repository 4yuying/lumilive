import {
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Link2,
  Pencil,
  Plus,
  Trash2,
  AudioLines,
  createElement,
  type IconNode,
} from 'lucide'
import { editEntry, stickLabel } from './queue-editor'
import { t } from './i18n'
import { scenes } from './show-options'
import { timestamp } from './transport'
import { chapterAt } from './setlist'
import type { Song, StagePlayer } from './player'
import type { SongQueue } from './queue'
import './queue.css'

function action(key: string, label: string, icon: IconNode, run: () => void, withLabel = false) {
  const button = document.createElement('button')
  button.dataset.action = key
  button.title = button.ariaLabel = t(label)
  button.append(createElement(icon))
  if (withLabel) button.append(t(label))
  button.onclick = run
  return button
}
export function showQueue(
  body: HTMLElement,
  queue: SongQueue,
  player: StagePlayer,
  play: (song: Song) => void,
  refresh: () => void,
  chapters: (song: Song, selected: boolean) => void,
) {
  const items = queue.items
  const active = (song: Song) => player.song.entry === song.entry
  const more = (song: Song) =>
    body.querySelector<HTMLButtonElement>('[data-entry="' + song.entry + '"] [data-action="more"]')
  function edit(original?: Song) {
    editEntry(body, {
      player,
      original,
      back: items.length ? () => render() : undefined,
      submit: (song, start, additional = []) => {
        if (original) {
          song.entry = original.entry
          items[items.indexOf(original)] = song
          if (active(original)) {
            if (original.id === song.id && original.start === song.start && original.end === song.end) {
              player.restyle(song)
              refresh()
            } else start = true
          }
        } else {
          song = queue.add(song)
          for (const extra of additional) queue.add(extra)
          if (!start && !player.song.linked) queue.queued = true
        }
        queue.save()
        if (start) return play(song)
        render()
        if (additional.length) {
          body.scrollTop = 0
          body.querySelector<HTMLButtonElement>('[data-action="share"]')?.focus({ preventScroll: true })
        } else more(song)?.focus()
      },
    })
  }
  function render(expanded?: Song) {
    if (!items.length) return edit()
    const scroll = body.scrollTop
    const header = document.createElement('div')
    header.className = 'queue-header'
    const label = document.createElement('strong')
    label.textContent = t('我的歌單') + ' · ' + items.length
    const share = action('share', '複製歌單連結', Link2, async () => {
      const link = queue.shareURL()
      try {
        await navigator.clipboard.writeText(link)
        info.textContent = t('已複製歌單連結')
      } catch {
        const field = document.createElement('input')
        field.readOnly = true
        field.ariaLabel = t('歌單連結')
        field.value = link
        info.replaceChildren(field)
        field.select()
      }
    })
    share.append(t('分享'))
    header.append(
      label,
      share,
      action('add', '加歌', Plus, () => edit(), true),
    )
    const info = document.createElement('p')
    info.className = 'fine queue-info'
    info.setAttribute('role', 'status')
    info.textContent = t(
      queue.queued && !player.song.linked
        ? '這支影片結束後，從歌單第一首開始連播。'
        : '連播時依序循環這份歌單。',
    )
    body.replaceChildren(header, info)
    if (items.length > 1 && items.some(active)) {
      const nav = document.createElement('div')
      nav.className = 'queue-nav'
      const jump = (dir: number) => {
        const song = queue.step(player.song, dir)
        if (song) play(song)
      }
      nav.append(
        action('prev', '上一首', ChevronLeft, () => jump(-1), true),
        action('next', '下一首', ChevronRight, () => jump(1), true),
      )
      body.append(nav)
    }
    items.forEach((song, index) => {
      const selected = active(song)
      const row = document.createElement('div')
      row.className = 'queue-item'
      row.dataset.entry = String(song.entry)
      row.classList.toggle('selected', selected)
      const select = document.createElement('button')
      select.className = 'choice'
      select.ariaPressed = String(selected)
      select.onclick = () => play(song)
      const heading = document.createElement('div')
      const title = document.createElement('strong')
      // Several recordings start with “オープニング”. Show their own
      // names for full-length entries so listeners can tell them apart.
      const chapter = song.start || song.end ? chapterAt(song.id, song.start) : undefined
      title.textContent =
        song.name || (song.title === 'YouTube 直播' ? song.id : t(chapter?.title ?? song.title))
      title.title = title.textContent
      const caption = document.createElement('small')
      const range = timestamp(song.start) + (song.end ? '–' + timestamp(song.end) : '')
      caption.textContent = [t(song.portrait ? '直式' : '橫式'), range, t(scenes[song.scene ?? 'auto'])].join(
        ' · ',
      )
      const dot = document.createElement('i')
      dot.className = 'queue-color'
      if (song.sticks) dot.style.background = song.sticks
      dot.title = dot.ariaLabel = stickLabel(song.sticks)
      caption.append(dot)
      if (song.lightTrack) {
        const badge = document.createElement('span')
        badge.className = 'cue-badge'
        badge.textContent = t('同步燈色')
        caption.append(badge)
      }
      heading.append(title, caption)
      const number = document.createElement('em')
      if (selected) number.append(createElement(AudioLines))
      else number.textContent = String(index + 1).padStart(2, '0')
      select.append(number, heading)
      const menu = action('more', '管理歌曲', Ellipsis, () => {
        render(expanded === song ? undefined : song)
        more(song)?.focus({ preventScroll: true })
        body.querySelector<HTMLElement>('.queue-tools')?.scrollIntoView({ block: 'nearest' })
      })
      menu.ariaExpanded = String(expanded === song)
      menu.ariaLabel = t('管理歌曲') + ' · ' + title.textContent
      row.append(select, menu)
      if (expanded === song) {
        const tools = document.createElement('div')
        tools.className = 'queue-tools'
        function move(delta: 1 | -1) {
          queue.move(song, delta)
          render(song)
          const btn = body.querySelector<HTMLButtonElement>(
            '[data-action="' + (delta === -1 ? 'up' : 'down') + '"]',
          )!
          if (btn.disabled) more(song)?.focus()
          else btn.focus()
          btn.parentElement!.scrollIntoView({ block: 'nearest' })
        }
        const up = action('up', '上移', ArrowUp, () => move(-1))
        const down = action('down', '下移', ArrowDown, () => move(1))
        up.disabled = index === 0
        down.disabled = index === items.length - 1
        tools.append(
          action('edit', '編輯', Pencil, () => edit(song), true),
          up,
          down,
          action('remove', '從歌單移除', Trash2, () => {
            items.splice(index, 1)
            queue.save()
            render()
            const undo = document.createElement('button')
            undo.className = 'undo-track'
            undo.textContent = t('已移除歌曲，按此復原')
            undo.onclick = () => {
              items.splice(index, 0, song)
              queue.save()
              render(song)
              more(song)?.focus()
            }
            body.prepend(undo)
            body.scrollTop = 0
            undo.focus({ preventScroll: true })
          }),
        )
        row.append(tools)
      }
      body.append(row)
      chapters(song, selected)
    })
    body.scrollTop = scroll
  }
  render()
}
