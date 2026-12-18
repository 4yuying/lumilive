import type { Song } from './player'

// Use one layout for the native player, the stage projection and WebGL fallback.
export class PlayerLayout {
  private venue: HTMLElement
  private spill = document.getElementById('spill')!
  private observer: ResizeObserver
  private bounds = ''
  onResize?: () => void
  onPlayerSize?: (width: number, height: number, inset: number) => void
  private header = document.querySelector('header')!
  private footer = document.querySelector('footer')!
  private transport = document.getElementById('transport')!
  private panel = document.getElementById('panel')!
  private preshow = document.getElementById('preshow')!
  private encore = document.getElementById('encore')!
  private viewDock = document.querySelector<HTMLElement>('.views')!
  private menuEdge = 0
  private menuRight = 0
  private dockLeft = 0
  private playerInset = 0
  private topInset = 0
  private bottomInset = 0
  private sideControls = false
  private trayWidth = 0
  width = 1
  height = 1

  get mobile() {
    return this.width < 690 || this.height < 540
  }

  private readonly webkit = CSS.supports('-webkit-touch-callout: none') || CSS.supports('-webkit-hyphens: none')
  private tiltStyle = ''
  tilt(q: number, width: number) {
    // WebKit can paint a perspective iframe as a parallelogram even though
    // its DOM bounds describe a trapezoid. Keep the screen plane square on
    // phones and let the camera position provide the seat parallax.
    if (this.mobile && this.webkit) q = 0
    const style = q ? `matrix3d(1,0,0,${2*q/width},0,${1-Math.abs(q)},0,0,0,0,1,0,${q*width/2},0,0,1)` : ''
    if (style !== this.tiltStyle) {
      this.tiltStyle = style
      this.screen.style.transform = this.spill.style.transform = style
    }
    return q
  }

  constructor(private screen: HTMLElement) {
    this.venue = screen.parentElement!
    this.observer = new ResizeObserver(() => this.measure())
    // Device insets are toolbar padding. Observe them even if the browser
    // changes its safe area without changing the visible viewport size.
    for (const part of [this.venue, this.header, this.footer, this.transport, this.viewDock])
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
    // device safe areas, translated labels and open menus.
    const header = this.header
    const footer = this.footer
    // A change to the phone's safe area can move the embedded content
    // even when the screen and its projection stay exactly the same size.
    const style = getComputedStyle(this.venue)
    this.playerInset = Math.min(
      parseFloat(style.getPropertyValue('--safe-left')),
      parseFloat(style.getPropertyValue('--safe-right')),
    ) || 0
    // Hiding the controls in place shouldn't jump the camera mid-song.
    if (!header.hidden || resized) {
      const gap = this.height < 370 ? 0 : 6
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
      this.menuEdge = 0
      this.menuRight = 0
      this.dockLeft = 0
      if (this.panel.classList.contains('song-menu')) {
        this.positionPlaylist()
        if (resized && document.activeElement?.matches('#stream-url, #stream-title, #mark-text'))
          document.activeElement.scrollIntoView({ block: 'center' })
      }
      if (this.panel.classList.contains('dock-menu')) this.positionDockMenu()
      if (this.panel.classList.contains('tool-menu')) {
        this.positionToolMenu()
        // The keyboard can shrink the menu after the browser focused the input.
        if (resized && document.activeElement?.id === 'nickname')
          document.activeElement.scrollIntoView({ block: 'nearest' })
      }
    }
    this.onResize?.()
  }

  private positionPlaylist() {
    const w = this.width,
      h = this.height
    const bar = this.transport.getBoundingClientRect()
    const stacked = w < 480 || (h >= 540 && (w < 690 || (w < 1024 && h > w)))
    const gap = w < 480 && h < 480 ? 4 : h < 540 ? 7 : 10
    // The keyboard can leave the stacked venue scrolled partway up the page.
    const bottom = Math.floor(bar.top - this.venue.getBoundingClientRect().top - gap)
    const headroom = Math.max(this.topInset, parseFloat(getComputedStyle(this.header).paddingTop) + gap)
    const room = bottom - headroom
    let width = w < 690 ? bar.width : Math.min(Math.max(bar.width, 316), 408)
    let height = Math.min(540, Math.round(h * 0.61), room)
    if (stacked) {
      // Stack player, setlist and transport, keeping the original iframe live.
      // Leave the lower edge of a landscape video in place on tall phones.
      // Moving it under a new tab can send the first tap to the old iframe.
      const portrait = this.venue.classList.contains('portrait')
      const target = portrait ? 368 : 200
      const preferred = !portrait && w < 690 ? Math.max(208, Math.round(h * 0.35)) : Math.round(h * 0.43)
      height = Math.min(preferred, 450, room - 200 - gap, Math.max(208, room - target - gap))
      this.topInset = headroom
      this.bottomInset = h - bottom + height + gap
    } else {
      // Prefer the existing left margin. Only move the player if the menu
      // would touch it. Short landscape phones keep the whole dock together.
      if (h < 540) {
        // The dock itself can be wider than the space beside the video.
        // Keep both edges inside the phone's safe area, even with a notch.
        this.menuRight = Math.floor(this.footer.getBoundingClientRect().right)
        width = Math.min(bar.width, this.menuRight - Math.ceil(bar.left + gap) - 200)
        height = room
      } else {
        width = Math.min(width, Math.max(308, Math.floor(w / 2 - h * 0.44 - bar.left - gap)))
      }
      this.menuEdge = Math.ceil(bar.left + width + gap)
    }
    const style = this.panel.style
    style.setProperty('--menu-left', bar.left + 'px')
    style.setProperty('--menu-bottom', h - bottom + 'px')
    style.setProperty('--menu-width', width + 'px')
    style.setProperty('--menu-height', height + 'px')
    this.panel.classList.toggle('fit', !stacked)
    this.panel.classList.toggle('low', height < 380)
  }

  private positionToolMenu() {
    const w = this.width,
      h = this.height
    const bar = this.header.getBoundingClientRect()
    const gap = h < 540 ? 7 : 10
    const top = Math.ceil(bar.bottom + gap)
    const bottom = this.footer.offsetHeight
      ? this.footer.offsetTop - gap
      : h - Math.ceil(parseFloat(getComputedStyle(this.footer).paddingBottom)) - gap
    const right = Math.floor(bar.right)
    const stacked = w < 480 || (w < 690 && h >= 540)
    const style = this.panel.style
    if (stacked) {
      // As with the setlist, keep the same iframe above the scrolling menu.
      // Reserve its full allowance even if a sign-in message arrives later.
      const room = bottom - this.topInset - gap
      const target = this.venue.classList.contains('portrait') ? 368 : 200
      const height = Math.min(460, Math.round(h * 0.53), room - 200, Math.max(240, room - target))
      const width = Math.min(420, bar.width)
      style.setProperty('--menu-left', bar.left + (bar.width - width) / 2 + 'px')
      style.setProperty('--menu-width', width + 'px')
      style.setProperty('--menu-height', height + 'px')
      style.setProperty('--menu-top', 'auto')
      style.setProperty('--menu-bottom', h - bottom + 'px')
      this.bottomInset = h - bottom + height + gap
    } else {
      // Align both menus to the toolbar. Prefer enough room for a 16:9
      // frame and keep YouTube's 200px minimum on short landscape phones.
      const width = Math.min(376, Math.max(294, right - 356 - gap), right - 200 - gap)
      style.setProperty('--menu-left', right - width + 'px')
      style.setProperty('--menu-width', width + 'px')
      style.setProperty('--menu-height', Math.min(580, bottom - top) + 'px')
      style.setProperty('--menu-top', top + 'px')
      style.setProperty('--menu-bottom', 'auto')
      this.menuRight = right - width - gap
    }
  }

  private positionDockMenu() {
    const w = this.width,
      h = this.height
    const dock = this.viewDock.getBoundingClientRect()
    const footer = this.footer.getBoundingClientRect()
    const gap = h < 540 ? 7 : 10
    const raised = dock.top < this.topInset
    const right = Math.floor(footer.right)
    const foot = Math.floor((this.sideControls ? dock.top : footer.top) - gap)
    const stackRoom = foot - this.topInset - 200 - gap
    // Keep the seven swatches above their button when there's room below the stage.
    const colors = this.footer.querySelector('#stick-color[aria-expanded="true"]')
    const aboveCheers = colors && !this.venue.classList.contains('portrait') && stackRoom >= 300
    const stacked = !raised && !this.sideControls &&
      (w < 690 || h > w || aboveCheers) && stackRoom >= 116
    if (this.sideControls) {
      // A portrait video on a sideways phone has playback controls to its left.
      this.dockLeft = Math.ceil(this.transport.getBoundingClientRect().right)
    }
    const reserveVideo = this.sideControls ? 200 + this.dockLeft : Math.min(356, Math.max(200, right - 238))
    const room = stacked ? footer.width : right - reserveVideo - gap
    const width = Math.floor(Math.min(318, Math.max(138, room)))
    const head = this.sideControls ? Math.max(gap, this.header.offsetTop) : this.topInset
    const portraitRoom = this.venue.classList.contains('portrait') ? 168 : 0
    const limit = stacked ? Math.min(stackRoom, Math.max(170, stackRoom - portraitRoom)) : foot - head
    const style = this.panel.style
    style.setProperty('--menu-width', width + 'px')
    style.setProperty('--menu-height', Math.max(0, Math.min(370, limit)) + 'px')
    let left = right - width
    if (stacked && colors) {
      const button = colors.getBoundingClientRect()
      left = Math.max(footer.left, Math.min(left, button.left + (button.width - width) / 2))
    }
    style.setProperty('--menu-left', left + 'px')
    // A sideways video can move the dock into the header. Leave the dock
    // there and open into the empty wing below the toolbar.
    const bottom = raised ? head + this.panel.offsetHeight : foot
    style.setProperty('--menu-bottom', h - bottom + 'px')
    if (stacked) this.bottomInset = Math.max(this.bottomInset, h - bottom + this.panel.offsetHeight + gap)
    else this.menuRight = right - width - gap
  }

  fit(song: Song, zoom: number) {
    const w = this.width,
      h = this.height
    const narrow = w < h * 0.92
    const portrait = song.portrait
    const sideControls = portrait && this.sideControls
    const phone = narrow && w < 690
    const minTop = sideControls ? 0 : this.topInset
    // On the shortest upright phones a tall player leaves less than one
    // line between the stage and the dock. Reserve space only while needed.
    const note =
      portrait && phone && h < 690 && this.panel.hidden && !this.header.hidden &&
      (!this.preshow.hidden || !this.encore.hidden)
    const bottom = sideControls ? 0 : this.bottomInset + (note ? 82 : 0)
    const available = Math.max(200, h - minTop - bottom)
    const leftEdge = this.dockLeft || this.menuEdge
    const rightEdge = this.menuRight || (leftEdge ? w - 8 : w)
    const roomWidth = Math.max(200, rightEdge - leftEdge)
    let width: number, height: number
    if (portrait) {
      // Quantise both axes together. A 228 × 406 iframe, for example, only
      // gets a 405px image from the player, leaving a black row along the deck.
      const lens = sideControls ? 0.79 : zoom + (phone ? 0.022 : 0)
      const target = Math.min(h * lens, w * (phone ? Math.min(1.25, zoom + 0.62) : 1.25))
      const sideRoom = sideControls ? 238 : h < 540 ? 104 : 0
      const units = Math.min(
        Math.floor(available / 16),
        Math.floor(Math.min(w - sideRoom, roomWidth) / 9),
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
        Math.floor(roomWidth / 16),
        Math.floor(available / 9),
        Math.round(Math.min(maxWidth / 16, (h * zoom) / 9)),
      )
      width = units >= 23 ? units * 16 : Math.min(roomWidth, 356)
      height = units >= 23 ? units * 9 : 200
    }
    // Use the same pixel-rounded origin for both the iframe and the 3D projection.
    const left = Math.max(leftEdge, Math.min(rightEdge - width, Math.round((w - width) / 2)))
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
    const bounds = `${width},${height},${left},${top},${this.playerInset}`
    if (bounds !== this.bounds) {
      this.bounds = bounds
      // Both layers use the same rounded edges, including in the WebGL fallback.
      // Preserve the animated lighting properties when the camera moves.
      const box = { width: width + 'px', height: height + 'px', left: left + 'px', top: top + 'px' }
      Object.assign(this.screen.style, box)
      Object.assign(this.spill.style, box)
      this.onPlayerSize?.(width, height, this.playerInset)
    }
    const speakerInset = sideControls ? this.trayWidth : 0
    return { width, height, left, centerY, narrow, portrait, sideControls, speakerInset }
  }
}
