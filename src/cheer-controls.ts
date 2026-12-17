import { keys } from './reactions'
import type { Cheer } from './room'
import type { Rhythm } from './rhythm'

interface ColorSlide {
  step(count: number): void
  finish(commit: boolean): void
}

// A tap uses the native click so dragging off the button can cancel it.
// Once a hold has fired, its release must not create a second click.
export function cheerControls(
  bar: HTMLElement,
  cheer: (kind: Cheer) => void,
  rhythm?: Rhythm,
  openColors?: () => ColorSlide,
) {
  const events = new AbortController()
  const { signal } = events
  const find = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLButtonElement>('[data-kind]') : null
  let held: HTMLButtonElement | null = null
  let pointer: number | undefined
  let key = ''
  let timer = 0
  let suppress: HTMLButtonElement | null = null
  let slide: ColorSlide | undefined
  let originX = 0
  let originY = 0
  let horizontal: boolean | undefined

  function moveSlide(event: PointerEvent) {
    if (!slide) return
    // Lock to the first deliberate direction. Keep the unused distance so
    // a fast swipe and many small pointer events travel the same steps.
    const dx = event.clientX - originX
    const dy = originY - event.clientY
    const step = 14
    if (Math.max(Math.abs(dx), Math.abs(dy)) < step) return
    horizontal ??= Math.abs(dx) >= Math.abs(dy)
    const count = Math.trunc((horizontal ? dx : dy) / step)
    if (!count) return
    if (horizontal) originX += count * step
    else originY -= count * step
    slide.step(count)
  }

  function stop(event?: Event) {
    clearTimeout(timer)
    held?.classList.remove('holding')
    held = null
    pointer = undefined
    key = ''
    const commit = event instanceof PointerEvent && event.type === 'pointerup'
    if (commit) moveSlide(event)
    slide?.finish(commit)
    slide = undefined
  }

  function startSlide() {
    if (!openColors || !held?.isConnected || bar.closest('[hidden]') || document.hidden) return stop()
    clearTimeout(timer)
    held.classList.remove('holding')
    suppress = held
    slide = openColors()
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
      // Capture before the color button's own menu handler. Keyboard clicks
      // have no pointer sequence and always keep their normal action.
      if (event.detail && event.target instanceof Node && suppress?.contains(event.target)) {
        event.stopPropagation()
        suppress = null
        return
      }
      const button = find(event.target)
      if (button) cheer(button.dataset.kind as Cheer)
      suppress = null
    },
    { signal, capture: true },
  )

  bar.addEventListener(
    'pointerdown',
    (event) => {
      if (event.button !== 0 || !event.isPrimary) return
      stop()
      suppress = null
      if (!(event.target instanceof Element)) return
      const button = event.target.closest<HTMLButtonElement>('#stick-color, [data-kind=wave], [data-kind=clap]')
      if (!button) return
      held = button
      pointer = event.pointerId
      originX = event.clientX
      originY = event.clientY
      horizontal = undefined
      button.setPointerCapture(pointer)
      timer = button.id === 'stick-color' ? window.setTimeout(startSlide, 260) : window.setTimeout(repeat, 330)
    },
    { signal },
  )
  bar.addEventListener(
    'pointermove',
    (event) => {
      if (!held || pointer !== event.pointerId) return
      if (slide) return moveSlide(event)
      const rect = held.getBoundingClientRect()
      // A stationary wave still repeats. Sliding up from a held wave
      // switches to the same picker without starting another cheer.
      if (
        openColors && event.clientY < rect.top - 8 &&
        (held.id === 'stick-color' || held.matches('[data-kind=wave].holding'))
      ) {
        startSlide()
        moveSlide(event)
        return
      }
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
    if (pointer === event.pointerId) stop(event)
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
