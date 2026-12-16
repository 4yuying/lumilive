import type { StagePlayer } from './player'
import type { Venue } from './venue'

// Fade the controls in place. Hiding them with display:none would resize
// the player when the phone rotates or the viewer opens a conversation.
export function quietControls(player: StagePlayer, venue: Venue) {
  const room = document.querySelector<HTMLElement>('#venue')!
  const header = room.querySelector('header')!
  const reveal = room.querySelector<HTMLButtonElement>('#show')!
  const events = new AbortController()
  let active = false
  let timer = 0

  function rest() {
    timer = 0
    if (!active || !venue.quiet || header.hidden || venue.reduced) return
    // A first-visit tip keeps the controls it explains in view, then lets
    // them rest once it steps aside.
    if (document.querySelector('#guide:not([hidden])')) {
      timer = window.setTimeout(rest, 1200)
      return
    }
    // Keep typing, keyboard navigation and the microphone indicator visible.
    if (
      document.querySelector(
        '#panel:not([hidden]), #live-chat:not([hidden]), footer #direct-chat, #follow.listening, #cheers .holding, #progress:active, #venue :is(button,a,input):focus-visible',
      )
    )
      return
    room.classList.add('resting')
    reveal.hidden = false
  }

  function wake(event?: Event) {
    if (room.classList.contains('resting')) {
      room.classList.remove('resting')
      reveal.hidden = !header.hidden
    }
    clearTimeout(timer)
    if (active && venue.quiet && !venue.reduced) timer = window.setTimeout(rest, event ? 2800 : 1200)
  }
  player.onPlayback = (playing) => {
    active = playing
    wake()
  }
  for (const name of ['pointermove', 'pointerdown', 'pointerup', 'keydown', 'focusin', 'click']) {
    document.addEventListener(name, wake, { signal: events.signal, passive: true })
  }
  return () => {
    player.onPlayback = undefined
    clearTimeout(timer)
    events.abort()
    room.classList.remove('resting')
  }
}
