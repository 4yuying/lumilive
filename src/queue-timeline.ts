import { t } from './i18n'
import { songs, type Song, watch } from './player'
import { chaptersFor } from './setlist'
import { parseTimeline, type Mark } from './timeline.mjs'
import { timestamp } from './transport'

declare const __LUMI_PUBLIC_SETLIST__: boolean

export function timelineEditor(host: HTMLElement, onChange: (active: boolean) => void) {
  host.innerHTML = `<details id="timeline">
    <summary>${t('用時間軸加歌')}</summary>
    <div class="timeline-sources">
      <button type="button" id="fill-marks" hidden>${t('套用內建分段')}</button>
      <button type="button" id="find-marks" hidden>${t('從 YouTube 尋找分段')}</button>
      <a id="mark-source" target="_blank" rel="noopener noreferrer" hidden></a>
    </div>
    <p class="fine">${t('貼上說明或留言，每行一個時間和曲名。時間從影片開頭算起，取代上方的單曲設定。')}</p>
    <textarea id="mark-text" rows="3" maxlength="24000" aria-label="${t('時間軸')}" placeholder="0:00  絶対零度&#10;3:15  アルテマ&#10;7:49  あいつら全員同窓会" spellcheck="false"></textarea>
    <div class="timeline-sources"><output aria-live="polite"></output><button type="button" id="select-marks" hidden></button></div>
    <div class="mark-list"></div>
  </details>`
  const box = host.querySelector('details')!
  const text = host.querySelector('textarea')!
  const fill = host.querySelector<HTMLButtonElement>('#fill-marks')!
  const find = host.querySelector<HTMLButtonElement>('#find-marks')!
  const link = host.querySelector('a')!
  const info = host.querySelector('output')!
  const select = host.querySelector<HTMLButtonElement>('#select-marks')!
  const list = host.querySelector<HTMLElement>('.mark-list')!
  let source: Song | undefined
  let rows: { mark: Mark; checkbox: HTMLInputElement }[] = []
  let pending: AbortController | undefined

  function selected() {
    return rows.filter((r) => r.checkbox.checked).map((r) => r.mark)
  }
  function update() {
    const count = selected().length
    select.hidden = !rows.length
    select.textContent = t(count === rows.length ? '取消全選' : '全選')
    info.textContent = rows.length
      ? t('已選 {0} / {1}', count, rows.length)
      : text.value.trim()
        ? t('請確認時間格式和曲名，每次最多 100 段。')
        : ''
    onChange(box.open && !!text.value.trim())
  }
  function draw() {
    list.replaceChildren()
    const marks = parseTimeline(text.value, source?.duration)
    rows = marks.map((mark) => {
      const label = document.createElement('label')
      const checkbox = document.createElement('input')
      checkbox.type = 'checkbox'
      checkbox.checked = true
      checkbox.onchange = update
      const title = document.createElement('span')
      title.textContent = mark.title
      title.title = mark.title
      const time = document.createElement('time')
      time.textContent = timestamp(mark.start)
      label.append(checkbox, time, title)
      list.append(label)
      return { mark, checkbox }
    })
    update()
  }
  select.onclick = () => {
    const checked = selected().length !== rows.length
    for (const row of rows) row.checkbox.checked = checked
    update()
  }
  function cancel() {
    pending?.abort()
    pending = undefined
    find.disabled = false
    link.hidden = true
  }
  text.oninput = () => {
    cancel()
    draw()
  }
  box.ontoggle = () => onChange(box.open && !!text.value.trim())
  fill.onclick = () => {
    if (!source) return
    cancel()
    text.value = (chaptersFor(source.id) ?? []).map((c) => timestamp(c.start) + '  ' + t(c.title)).join('\n')
    draw()
  }
  find.onclick = async () => {
    if (!source || find.hidden) return
    cancel()
    const request = (pending = new AbortController())
    const id = source.id
    find.disabled = true
    info.textContent = t('正在尋找分段…')
    try {
      const response = await fetch('/api/setlist?id=' + id, { credentials: 'omit', signal: request.signal })
      if (!response.ok) throw Error()
      const data = await response.json()
      if (pending !== request || !host.isConnected || source?.id !== id) return
      if (data.id !== id || !Array.isArray(data.marks) || data.marks.length < 2) throw Error()
      text.value = data.marks
        .map((m: Mark) => timestamp(m.start) + (m.end ? ' – ' + timestamp(m.end) : '') + '  ' + m.title)
        .join('\n')
      link.href = watch(source, 0) + (data.comment ? '&lc=' + encodeURIComponent(data.comment) : '')
      link.textContent = t(data.comment ? '原留言' : '影片說明') + ' ↗'
      link.hidden = false
      draw()
    } catch {
      if (pending === request) info.textContent = t('未取得分段，請貼上時間軸。')
    } finally {
      if (pending === request) {
        pending = undefined
        find.disabled = false
      }
    }
  }
  return {
    source(song?: Song) {
      cancel()
      if (source && source.id !== song?.id) text.value = ''
      source = song
      fill.hidden = !song || !chaptersFor(song.id)
      find.hidden = !__LUMI_PUBLIC_SETLIST__ || !song || !songs.some((s) => s.id === song.id)
      draw()
    },
    selection() {
      if (!box.open || !text.value.trim()) return
      const marks = selected()
      if (!marks.length) {
        info.textContent = t('請至少勾選一個有效段落。')
        text.focus()
      }
      return marks
    },
  }
}
