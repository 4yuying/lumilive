// Prefer the strip below the player, then either wing on a sideways phone.
// Stay below the iframe in stacking order even while the camera is moving.
export class StageNote {
  private observer = new ResizeObserver(() => this.place())
  private changes = new MutationObserver(() => this.place())
  private venue = document.getElementById('venue')!
  private screen = document.getElementById('screen')!
  constructor(readonly node: HTMLElement) {}

  show() {
    this.node.hidden = false
    const parts = this.venue.querySelectorAll('header, footer, #status, #show, #guide')
    for (const part of [this.venue, this.screen, ...parts]) this.observer.observe(part)
    // A camera or menu can move the player without resizing it. Don't
    // observe the note's own size, which is a result of placing it.
    this.changes.observe(this.screen, { attributeFilter: ['style'] })
    const guide = document.getElementById('guide')
    if (guide) this.changes.observe(guide, { attributeFilter: ['style', 'hidden'] })
    this.changes.observe(this.node, { childList: true, subtree: true })
    this.changes.observe(document.getElementById('panel')!, { attributeFilter: ['hidden'] })
    this.place()
  }

  hide() {
    this.node.hidden = true
    this.observer.disconnect()
    this.changes.disconnect()
  }

  private place() {
    const node = this.node
    if (!node.offsetWidth) return
    const room = this.venue.getBoundingClientRect()
    const video = this.screen.getBoundingClientRect()
    const controls = this.venue.querySelectorAll('header > *, footer > *, #status:not(:empty), #show')
    const obstacles = [...controls].map((part) => part.getBoundingClientRect()).filter((box) => box.width)
    const guide = document.getElementById('guide')?.getBoundingClientRect()
    const slots = [
      [room.left, video.bottom, room.right, room.bottom],
      [room.left, room.top, video.left, room.bottom],
      [video.right, room.top, room.right, room.bottom],
      [room.left, room.top, room.right, video.top],
    ]
    const gap = 6
    for (const [x, y, right, bottom] of slots) {
      const available = Math.floor(right - x - 2 * gap)
      if (available < 50) continue
      node.classList.toggle('slim', available < 80)
      node.style.maxWidth = available + 'px'
      const w = node.offsetWidth, h = node.offsetHeight
      if (node.scrollWidth > w || h + gap * 2 > bottom - y) continue
      const left = Math.round((x + right - w) / 2)
      const ideal = y === video.bottom ? y + 30 : bottom === video.top ? bottom - h - gap : (y + bottom - h) / 2
      const across = (box: DOMRect) => left < box.right + gap && left + w > box.left - gap
      const blocked = obstacles.filter(across)
      const positions = [ideal, y + gap, bottom - h - gap]
      for (const box of blocked) positions.push(box.bottom + gap, box.top - h - gap)
      if (guide?.width && across(guide)) positions.push(guide.top - h - gap)
      const fits = positions.map(Math.round).filter((top) =>
        top >= y + gap && top + h <= bottom - gap &&
        !blocked.some((box) => top < box.bottom + 4 && top + h > box.top - 4),
      )
      if (!fits.length) continue
      fits.sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal))
      const clear = fits.find((top) => !guide?.width || !across(guide) ||
        top >= guide.bottom + gap || top + h <= guide.top - 4)
      node.classList.toggle('alone', clear === undefined)
      node.style.left = left - room.left + 'px'
      node.style.top = (clear ?? fits[0]) - room.top + 'px'
      node.style.visibility = ''
      return
    }
    node.classList.remove('alone')
    node.style.visibility = 'hidden'
  }
}
