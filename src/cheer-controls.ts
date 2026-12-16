import { keys } from './reactions'
import type { Cheer } from './room'
import type { Rhythm } from './rhythm'

// A tap uses the native click so dragging off the button can cancel it.
// Once a hold has fired, its release must not create a second click.
export function cheerControls(bar: HTMLElement, cheer: (kind: Cheer) => void, rhythm?: Rhythm) {
  const events = new AbortController()
  const { signal } = events
  const find = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLButtonElement>('[data-kind]') : null
  let held: HTMLButtonElement | null = null
  let pointer: number | undefined
  let key = ''
  let timer = 0
  let suppress: HTMLButtonElement | null = null

  function stop() {
    clearTimeout(timer)
    held?.classList.remove('holding')
    held = null
    pointer = undefined
    key = ''
  }

  function repeat() {
    if (!held?.isConnected || bar.closest('[hidden]') || document.hidden) return stop()
    const kind = held.dataset.kind as Cheer
    held.classList.add('holding')
    if (pointer !== undefined) suppress = held
    cheer(kind)
    // Claps land on the beat. Renew the longer wave every two beats.
    const beats = kind === 'wave' ? 2 : 1
    timer = window.setTimeout(repeat, rhythm?.untilBeat(beats) ?? 500 * beats)
  }

  bar.addEventListener(
    'click',
    (event) => {
      const button = find(event.target)
      if (button && (button !== suppress || !event.detail)) cheer(button.dataset.kind as Cheer)
      suppress = null
    },
    { signal },
  )

  bar.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || !event.isPrimary) return
      stop()
      suppress = null
      const button = find(event.target)
      if (!button?.matches('[data-kind=wave], [data-kind=clap]')) return
      held = button
      pointer = event.pointerId
      button.setPointerCapture(pointer)
      timer = window.setTimeout(repeat, 330)
    },
    { signal },
  )
  bar.addEventListener(
    'pointermove',
    (event) => {
      if (!held || pointer !== event.pointerId) return
      const rect = held.getBoundingClientRect()
      if (
        event.clientX < rect.left - 8 ||
        event.clientX > rect.right + 8 ||
        event.clientY < rect.top - 8 ||
        event.clientY > rect.bottom + 8
      ) {
        suppress = held
        stop()
      }
    },
    { signal },
  )
  function release(event: PointerEvent) {
    if (pointer === event.pointerId) stop()
  }
  bar.addEventListener('pointerup', release, { signal })
  bar.addEventListener('pointercancel', release, { signal })
  bar.addEventListener('lostpointercapture', release, { signal })
  bar.addEventListener(
    'contextmenu',
    (event) => {
      if (held) event.preventDefault()
    },
    { signal },
  )

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') stop()
      if (
        event.isComposing ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !(event.target instanceof Element) ||
        event.target.closest('#panel, #live-chat, #direct-chat, input, select, textarea, [contenteditable]')
      )
        return
      const native = event.key === ' ' || event.key === 'Enter'
      if (!native && !/^[1-4]$/.test(event.key)) return
      const button = native
        ? find(event.target)
        : bar.querySelector<HTMLButtonElement>('[data-kind="' + keys[Number(event.key) - 1] + '"]')
      if (!button) return
      event.preventDefault()
      if (event.repeat) return
      stop()
      const kind = button.dataset.kind as Cheer
      cheer(kind)
      if (kind === 'clap' || kind === 'wave') {
        held = button
        key = event.key
        timer = window.setTimeout(repeat, rhythm?.untilBeat(1, 330) ?? 500)
      }
    },
    { signal },
  )
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.key === key) stop()
    },
    { signal },
  )
  window.addEventListener('blur', stop, { signal })
  document.addEventListener('visibilitychange', stop, { signal })
  return () => {
    events.abort()
    stop()
  }
}
