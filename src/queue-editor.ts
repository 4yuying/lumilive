import { createElement, ChevronLeft, Check } from 'lucide'
import { t } from './i18n'
import { liveFromLink, songs, watch, type Song, type StagePlayer } from './player'
import { chaptersFor } from './setlist'
import { timestamp } from './transport'
import { scenes, configure, showOptions, type Scene } from './show-options'
import { timelineEditor } from './queue-timeline'
import { stickColors } from './penlight-colors'

export function stickLabel(color?: string) {
  if (!color) return t('跟隨舞台')
  const name = Object.entries(stickColors).find(([, hex]) => hex === color)?.[0]
  return name ? t(name) : color.toUpperCase()
}

interface EditorOptions {
  player: StagePlayer
  original?: Song
  back?: () => void
  submit: (song: Song, play: boolean, additional?: Song[]) => void
}
export function editEntry(host: HTMLElement, { player, original, back, submit }: EditorOptions) {
  const form = document.createElement('form')
  form.id = 'open-stream'
  host.replaceChildren(form)
  const input = <T extends HTMLElement = HTMLInputElement>(id: string) => form.querySelector<T>('#' + id)!
  const button = (id: string) => input<HTMLButtonElement>(id)
  // Only translated UI strings enter markup. User-entered data goes through
  // form properties or textContent, including the optional display name.
  form.innerHTML = `
    <div class="queue-header">
      ${back ? '<button id="queue-back" type="button"></button>' : ''}
      <strong>${t(original ? '編輯歌曲' : '新增歌曲')}</strong>
      ${original ? '' : '<button type="button" id="use-current">' + t('用目前這首') + '</button>'}
    </div>
    <div class="source-heading">
      <label for="stream-url">${t('YouTube 網址或嵌入碼')}</label>
      <select id="stream-library" aria-label="${t('內建場次')}"><option value="">${t('內建場次')}</option></select>
    </div>
    <input id="stream-url" required type="text" inputmode="url" maxlength="4096" placeholder="https://youtu.be/…" autocomplete="off" />
    <p id="stream-error" role="alert"></p>
    <select id="stream-section" aria-label="${t('分段播放')}" hidden></select>
    <div class="entry-meta">
      <input id="stream-title" maxlength="80" placeholder="${t('曲名（選填）')}" aria-label="${t('曲名（選填）')}" autocomplete="off">
      <select id="stream-layout" aria-label="${t('直播方向')}">
        <option value="portrait">${t('直式')} 9:16</option>
        <option value="landscape">${t('橫式')} 16:9</option>
      </select>
    </div>
    ${original ? '' : '<div id="timeline-host"></div>'}
    ${original?.lightTrack ? '<label class="line" id="keep-lights">' + t('保留儲存的燈色') + '<input type="checkbox" id="keep-track" checked class="switch"></label>' : ''}
    <fieldset class="scene-picker">
      <legend>${t('舞台場景')}</legend>
      <div>${Object.entries(scenes)
        .map(
          ([value, name]) => `
        <label><input type="radio" name="scene" value="${value}"><span class="scene-thumb" data-scene="${value}"></span>
          <span>${t(name)}</span></label>`,
        )
        .join('')}</div>
    </fieldset>
    <fieldset class="stick-picker">
      <legend>${t('全場螢光棒')}<output id="stick-name"></output></legend>
      <div>
        <label title="${t('跟隨舞台')}" class="automatic"><input type="radio" name="sticks" value="auto" aria-label="${t('跟隨舞台')}"><span></span></label>
        ${Object.entries(stickColors)
          .map(
            ([name, value]) => `<label style="--tone:${value}" title="${t(name)}">
          <input type="radio" name="sticks" value="${value}" aria-label="${t(name)}"><span></span></label>`,
          )
          .join('')}
        <label class="custom" title="${t('自訂顏色')}"><input type="color" id="custom-stick" value="#ff5533" aria-label="${t('自訂顏色')}"><span></span></label>
      </div>
    </fieldset>
    <div class="queue-buttons">
      <button type="submit" class="primary" id="play-track">${t(original ? '儲存變更' : '加入並播放')}</button>
      ${original ? '' : '<button type="submit" id="append-track" class="secondary">' + t('加入歌單') + '</button>'}
    </div>`
  if (back) {
    const cancel = button('queue-back')
    cancel.append(createElement(ChevronLeft))
    cancel.title = cancel.ariaLabel = t('返回歌單')
    cancel.onclick = back
  }
  const url = input('stream-url')
  const title = input('stream-title')
  const layout = input<HTMLSelectElement>('stream-layout')
  const section = input<HTMLSelectElement>('stream-section')
  const library = input<HTMLSelectElement>('stream-library')
  const timeline = original
    ? undefined
    : timelineEditor(input('timeline-host'), (active) => {
        section.disabled = active
        title.disabled = active
      })
  for (const song of songs) library.add(new Option(t(song.title), song.id))
  const address = (song: Song) => watch(song) + (song.end ? '&end=' + song.end : '')
  layout.value = (original ?? player.song).portrait ? 'portrait' : 'landscape'
  if (original) {
    url.value = address(original)
    title.value = original.name ?? ''
  }
  const selectedScene = original?.scene ?? 'auto'
  inputRadio('scene', selectedScene).checked = true
  function inputRadio(name: string, value: string) {
    return form.querySelector<HTMLInputElement>('input[name="' + name + '"][value="' + value + '"]')!
  }
  const custom = input('custom-stick')
  const sticks = form.querySelectorAll<HTMLInputElement>('[name=sticks]')
  let color = original?.sticks
  const showColor = () => {
    for (const radio of sticks) radio.checked = radio.value === (color ?? 'auto')
    const active = !!color && !Array.from(sticks).some((r) => r.checked)
    custom.parentElement!.classList.toggle('picked', active)
    if (active && color) custom.value = color
    custom.parentElement!.style.setProperty('--tone', custom.value)
    input('stick-name').textContent = stickLabel(color)
  }
  for (const radio of sticks)
    radio.onchange = () => {
      color = radio.value === 'auto' ? undefined : radio.value
      showColor()
    }
  custom.oninput = () => {
    color = custom.value
    showColor()
  }
  showColor()
  for (const swatch of form.querySelectorAll('.stick-picker span')) swatch.append(createElement(Check))
  // A timestamp alone still starts the full recording at that position.
  // Choosing a song explicitly bounds it at the following chapter.
  function readSource() {
    const source = liveFromLink(url.value, layout.value === 'portrait')
    if (!source || section.hidden || section.value === 'source') return source
    if (section.value === '') return { ...source, end: undefined }
    const chapters = chaptersFor(source.id)
    const index = chapters?.findIndex((c) => c.start === Number(section.value)) ?? -1
    if (chapters && index >= 0) {
      source.start = chapters[index].start
      source.end = chapters[index + 1]?.start ?? (source.duration ? Math.ceil(source.duration) : undefined)
    }
    return source
  }
  const detectSource = () => {
    const source = liveFromLink(url.value, layout.value === 'portrait')
    layout.disabled = songs.some((song) => song.id === source?.id)
    if (source) layout.value = source.portrait ? 'portrait' : 'landscape'
    input('stream-error').textContent = ''
    timeline?.source(source)
    if (original?.lightTrack) input('keep-lights').hidden = source?.id !== original.id
    section.replaceChildren()
    const chapters = source && chaptersFor(source.id)
    section.hidden = !chapters
    if (!source || !chapters) return
    const toEnd = timestamp(source.start) + ' → ' + t('片尾')
    section.add(new Option(toEnd, ''))
    if (source.end) {
      section.add(new Option(timestamp(source.start) + ' – ' + timestamp(source.end), 'source'))
      section.value = 'source'
    }
    const group = document.createElement('optgroup')
    group.label = t('只播選取的段落')
    section.append(group)
    chapters.forEach((chapter, i) => {
      const end = chapters[i + 1]?.start ?? Math.ceil(source.duration ?? 0)
      const option = new Option(timestamp(chapter.start) + ' · ' + t(chapter.title), String(chapter.start))
      group.append(option)
      if (source.end === end && source.start === chapter.start) option.selected = true
    })
  }
  url.oninput = detectSource
  detectSource()
  function selectSource(song: Song) {
    layout.value = song.portrait ? 'portrait' : 'landscape'
    url.value = address(song)
    detectSource()
    url.scrollLeft = 0
  }
  library.onchange = () => {
    const source = songs.find((song) => song.id === library.value)
    if (source) selectSource(source)
    library.value = ''
  }
  if (!original)
    button('use-current').onclick = () => {
      const { song, chapter } = player
      selectSource(song)
      if (chapter && !song.end) section.value = String(chapter.start)
    }
  form.onsubmit = (event) => {
    event.preventDefault()
    const source = readSource()
    if (!source) {
      input('stream-error').textContent = t('請使用有效的 YouTube 影片或直播網址。')
      url.focus()
      return
    }
    const scene = form.querySelector<HTMLInputElement>('[name=scene]:checked')!.value as Scene
    const settings = showOptions(
      new URLSearchParams({ scene, sticks: color?.slice(1) ?? '', name: title.value }),
    )
    if (original?.lightTrack && original.id === source.id && input('keep-track').checked)
      settings.lightTrack = original.lightTrack
    const play = !original && event.submitter?.id !== 'append-track'
    const marks = timeline?.selection()
    if (marks) {
      if (!marks.length) return
      const rows = marks.map(({ start, end, title }) =>
        configure(
          { ...source, start, end: end ?? (source.duration ? Math.ceil(source.duration) : undefined) },
          { ...settings, name: title },
        ),
      )
      submit(rows[0], play, rows.slice(1))
    } else submit(configure(source, settings), play)
  }
  host.scrollTop = 0
}
