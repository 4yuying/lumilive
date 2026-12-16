import type { Song } from './player'

// Use one layout for the native player, the stage projection and WebGL fallback.
export class PlayerLayout {
  private venue: HTMLElement
  private spill = document.getElementById('spill')!
  private observer: ResizeObserver
  private bounds = ''
  onResize?: () => void
  private header = document.querySelector('header')!
  private footer = document.querySelector('footer')!
  private topInset = 0
  private bottomInset = 0
  private sideControls = false
  private trayWidth = 0
  width = 1
  height = 1

  constructor(private screen: HTMLElement) {
    this.venue = screen.parentElement!
    this.observer = new ResizeObserver(() => this.measure())
    // Device insets are toolbar padding. Observe them even if the browser
    // changes its safe area without changing the visible viewport size.
    for (const part of [this.venue, this.header, this.footer])
      this.observer.observe(part, { box: 'border-box' })
    this.measure()
  }

  destroy() {
    this.observer.disconnect()
  }

  measure() {
    const resized = this.width !== this.venue.clientWidth || this.height !== this.venue.clientHeight
    this.width = this.venue.clientWidth
    this.height = this.venue.clientHeight
    // Only measure the toolbar positions when layout changes. This includes
    // device safe areas, translated labels and the bottom sheet on phones.
    const header = this.header
    const footer = this.footer
    // Hiding the controls in place shouldn't jump the camera mid-song.
    if (!header.hidden || resized) {
      const gap = this.height < 350 ? 0 : 6
      this.sideControls = getComputedStyle(header).getPropertyValue('--side-controls').trim() === '1'
      if (this.sideControls && header.offsetWidth) {
        // When the phone is sideways, the header tools and the cheers
        // occupy the wings at PA height. Reserve the wider side on both.
        const left = header.querySelector<HTMLElement>('.tools')!
        const right = footer.querySelector<HTMLElement>('#cheers')!
        this.trayWidth = Math.max(
          header.offsetLeft + left.offsetLeft + left.offsetWidth,
          this.width - footer.offsetLeft - right.offsetLeft,
        )
      }
      this.topInset = header.offsetHeight ? header.offsetTop + header.offsetHeight + gap : 0
      this.bottomInset = footer.offsetHeight ? this.height - footer.offsetTop + gap : 0
    }
    this.onResize?.()
  }

  fit(song: Song, zoom: number) {
    const w = this.width,
      h = this.height
    const narrow = w < h * 0.92
    const portrait = song.portrait
    const sideControls = portrait && this.sideControls
    const phone = narrow && w < 690
    const minTop = sideControls ? 0 : this.topInset
    const bottom = sideControls ? 0 : this.bottomInset
    const available = Math.max(200, h - minTop - bottom)
    let width: number, height: number
    if (portrait) {
      // Quantise both axes together. A 228 × 406 iframe, for example, only
      // gets a 405px image from the player, leaving a black row along the deck.
      const lens = sideControls ? 0.79 : zoom + (phone ? 0.022 : 0)
      const target = Math.min(h * lens, w * (phone ? Math.min(1.25, zoom + 0.62) : 1.25))
      const sideRoom = sideControls ? 238 : h < 540 ? 104 : 0
      const units = Math.min(
        Math.floor(available / 16),
        Math.floor((w - sideRoom) / 9),
        Math.max(23, Math.round(target / 16)),
      )
      width = units >= 23 ? units * 9 : 200
      height = units >= 23 ? units * 16 : Math.max(200, Math.min(356, available))
    } else {
      const horizontalLimit = song.show === 'studio' ? Math.max(356, w * 0.8) : w
      // At 356px a landscape image can fill the minimum 200px-high player.
      // Give up the side margins first on the few phones close to that limit.
      const maxWidth = Math.max(
        356,
        Math.min(horizontalLimit, w * (narrow ? 0.94 : Math.min(0.89, 0.72 + zoom - 0.48))),
      )
      // Keep the deck flush against horizontal video too. Prefer whole 16:9
      // units, with a 356 × 200 fallback where 368 × 207 would not fit.
      const units = Math.min(
        Math.floor(w / 16),
        Math.floor(available / 9),
        Math.round(Math.min(maxWidth / 16, (h * zoom) / 9)),
      )
      width = units >= 23 ? units * 16 : Math.min(w, 356)
      height = units >= 23 ? units * 9 : 200
    }
    // Use the same pixel-rounded origin for both the iframe and the 3D projection.
    const left = Math.round((w - width) / 2)
    const aim =
      !minTop && !bottom
        ? 0.5
        : (phone && portrait ? 0.37 : narrow && !portrait ? 0.39 : 0.38) + (zoom - 0.487) * 0.32
    // Keep most of the spare height for the front edge of the stage when
    // a tall player sits between the two sets of landscape phone controls.
    const top = sideControls
      ? Math.round((h - height) * 0.24)
      : Math.max(minTop, Math.min(h - bottom - height, Math.round(h * aim - height * 0.5)))
    const centerY = top + height * 0.5
    const bounds = `${width},${height},${left},${top}`
    if (bounds !== this.bounds) {
      this.bounds = bounds
      // Both layers use the same rounded edges, including in the WebGL fallback.
      // Preserve the animated lighting properties when the camera moves.
      const box = { width: width + 'px', height: height + 'px', left: left + 'px', top: top + 'px' }
      Object.assign(this.screen.style, box)
      Object.assign(this.spill.style, box)
    }
    const speakerInset = sideControls ? this.trayWidth : 0
    return { width, height, left, centerY, narrow, portrait, sideControls, speakerInset }
  }
}
