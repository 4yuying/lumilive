import { createElement, RotateCcw, RotateCw } from 'lucide'
import { t } from './i18n'
import type { StagePlayer } from './player'
import { chapterAt } from './setlist'

export function timestamp(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(total / 60)
  const pair = (n: number) => String(n).padStart(2, '0')
  const prefix = minutes < 60 ? minutes : Math.floor(minutes / 60) + ':' + pair(minutes % 60)
  return prefix + ':' + pair(total % 60)
}

export function transport(player: StagePlayer, hasRenderer: boolean) {
  const back = document.querySelector<HTMLButtonElement>('#rewind')!
  const forward = document.querySelector<HTMLButtonElement>('#forward')!
  const progress = document.querySelector<HTMLInputElement>('#progress')!
  const elapsed = document.querySelector<HTMLElement>('#elapsed')!
  const duration = document.querySelector<HTMLElement>('#duration')!
  let dragSelection: number | undefined
  let finger: { id: number; track: DOMRect } | undefined
  let previous = ''
  for (const [button, step] of [
    [back, -10],
    [forward, 10],
  ] as const) {
    const label = document.createElement('span')
    label.textContent = '10'
    button.replaceChildren(createElement(step < 0 ? RotateCcw : RotateCw), label)
    button.onclick = () => {
      player.seek(player.position + step)
      refresh()
    }
  }

  function localize() {
    back.ariaLabel = t('倒退 10 秒')
    forward.ariaLabel = t('快轉 10 秒')
    back.title = back.ariaLabel + ' (J)'
    forward.title = forward.ariaLabel + ' (L)'
    progress.ariaLabel = t('播放進度')
    previous = ''
  }

  function paint(time: number, length: number) {
    const label = timestamp(time)
    const chapter = chapterAt(player.song.id, time + player.lowerBound)
    if (elapsed.textContent !== label) elapsed.textContent = label
    progress.setAttribute('aria-valuetext', chapter ? chapter.title + ' · ' + label : label)
    progress.style.setProperty('--played', (length ? (100 * time) / length : 0) + '%')
  }

  function refresh() {
    const length = Math.max(0, Math.floor(player.upperBound - player.lowerBound))
    const disabled = !length || player.state === 'loading' || player.state === 'error'
    // An adjacent excerpt can take over the same iframe before release.
    if (dragSelection !== undefined) {
      if (dragSelection === player.selection && !disabled) return
      clearDrag()
    }
    const position = player.state === 'ended' ? length : player.position - player.lowerBound
    // A live stream or a failed load can report a clock before its length.
    const time = Math.max(0, Math.floor(length ? Math.min(length, position) : position))
    const key = [player.song.id, player.lowerBound, length, time, player.state].join('/')
    if (previous === key) return
    previous = key
    back.disabled = disabled || time === 0
    forward.disabled = disabled || time >= length
    progress.disabled = disabled
    progress.max = String(length || 1)
    progress.value = String(length ? time : 0)
    duration.hidden = !length && player.state === 'error'
    duration.textContent = length ? timestamp(length) : '–:––'
    paint(time, length)
  }

  // Keep the original finger even when it strays above the narrow track.
  // Suppress the native touch drag and its synthetic click so release seeks once.
  function preview(x: number, track: DOMRect) {
    progress.valueAsNumber = Math.round(Number(progress.max) * (x - track.left) / track.width)
    paint(progress.valueAsNumber, Number(progress.max))
  }
  progress.ontouchstart = (event) => {
    if (progress.disabled) return
    event.preventDefault()
    if (finger) return
    const touch = event.changedTouches[0]
    // The elapsed label can grow from 9:59 to 10:00 under a stationary finger.
    const track = progress.getBoundingClientRect()
    if (!track.width) return
    finger = { id: touch.identifier, track }
    dragSelection = player.selection
    progress.classList.add('scrubbing')
    preview(touch.clientX, track)
  }
  progress.ontouchmove = progress.ontouchend = (event: TouchEvent) => {
    if (!finger) return
    const { id, track } = finger
    const touch = Array.from(event.changedTouches).find((t) => t.identifier === id)
    if (!touch) return
    preview(touch.clientX, track)
    if (event.type === 'touchend') commit()
  }
  progress.ontouchcancel = cancel
  // Mouse and keyboard retain native range behaviour.
  progress.oninput = () => {
    dragSelection ??= player.selection
    paint(progress.valueAsNumber, Number(progress.max))
  }
  progress.onchange = commit
  function commit() {
    if (dragSelection === player.selection && !progress.disabled)
      player.seek(player.lowerBound + progress.valueAsNumber)
    cancel()
  }
  function clearDrag() {
    finger = undefined
    dragSelection = undefined
    progress.classList.remove('scrubbing')
    previous = ''
  }
  function cancel() {
    if (dragSelection === undefined) return
    clearDrag()
    refresh()
  }
  progress.onpointercancel = progress.onblur = cancel
  window.addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', cancel)
  const timer = window.setInterval(() => {
    if (document.hidden) {
      // Animation frames stop in a hidden tab. Keep bounded excerpts
      // from running past the listener's selected end time.
      if (player.song.end && player.state === 'playing') player.sampleTime()
      return
    }
    if (!hasRenderer) player.sampleTime()
    refresh()
  }, 200)
  function dispose() {
    window.clearInterval(timer)
    window.removeEventListener('blur', cancel)
    document.removeEventListener('visibilitychange', cancel)
  }
  return { localize, refresh, dispose }
}
