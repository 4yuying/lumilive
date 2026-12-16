import { linkedSong, type Song } from './player'
import { songHash } from './show-options'

const key = 'lumilive.queue.v1'

function readList(value: string | null) {
  if (!value) return []
  try {
    const links: unknown = JSON.parse(value)
    if (!Array.isArray(links)) return []
    const songs: Song[] = []
    for (const link of links) {
      if (typeof link !== 'string' || !link.startsWith('#live/')) return []
      const song = linkedSong(link)
      if (!song) return []
      songs.push(song)
    }
    return songs
  } catch {
    return []
  }
}

// Entries have their own identity. Two songs may be different timestamps
// from one concert, or even the same timestamp with different staging.
export class SongQueue {
  private serial = 0
  private storageKey: string
  private current: () => Song
  queued = false
  items: Song[] = []
  constructor(getCurrent: () => Song) {
    this.current = getCurrent
    const current = getCurrent()
    const query = new URLSearchParams(location.hash.split('?')[1])
    const shared = current.linked ? readList(query.get('list')) : []
    // A shared list in the current tab must leave the listener's own list
    // intact. Back/forward and reload each restore their own working copy.
    const previous = history.state?.queue
    const returning = !shared.length && previous?.hash === location.hash
    this.storageKey = shared.length
      ? key + '.' + crypto.getRandomValues(new Uint32Array(2)).join('-')
      : returning
        ? previous.key
        : key
    let saved: Song[] = []
    let restored = false
    if (!shared.length) {
      try {
        const encoded = sessionStorage.getItem(this.storageKey)
        saved = readList(encoded)
        restored = returning && encoded !== null
      } catch {
        /* In-memory only. */
      }
    }
    for (const song of shared.length ? shared : saved) this.add(song)
    if (restored) this.queued = previous.queued && !!this.items.length
    if (current.linked && !(restored && previous.index === -1)) {
      // A listener may have selected a different chapter, or placed the
      // same video in their list twice. Retain the specific queue entry.
      const prior = restored ? this.items[previous.index] : undefined
      const same =
        prior && prior.id === current.id
          ? prior
          : this.items.find((song) => songHash(song) === songHash(current))
      current.entry = (same ?? this.add(current)).entry
    }
    this.save(shared.length ? songHash(current) : location.hash)
  }
  add(song: Song) {
    const entry = { ...song, entry: ++this.serial }
    this.items.push(entry)
    return entry
  }
  save(hash = location.hash) {
    if (!this.items.length) this.queued = false
    const current = this.current()
    const index = this.items.findIndex((song) => song.entry === current.entry)
    try {
      sessionStorage.setItem(this.storageKey, this.serialize())
      const queue = { key: this.storageKey, hash, index, queued: this.queued }
      history.replaceState({ ...history.state, queue }, '', hash || location.href)
    } catch {
      /* The open queue still works. Leave the share URL intact if storage is unavailable. */
    }
  }
  private serialize() {
    return JSON.stringify(this.items.map((song) => songHash(song)))
  }
  shareURL() {
    const hash = songHash(this.items[0])
    // URL fragments are local to the page. No upload or sign-in is needed.
    return (
      location.origin +
      location.pathname +
      hash +
      (hash.includes('?') ? '&' : '?') +
      new URLSearchParams({ list: this.serialize() }).toString()
    )
  }
  step(current: Song, direction: number, skipped: ReadonlySet<string> = new Set<string>()) {
    const count = this.items.length
    const index = this.items.findIndex((song) => song.entry === current.entry)
    for (let step = 1; step <= count; step++) {
      const next = this.items[(index + step * direction + count) % count]
      if (!skipped.has(next.id)) return next
    }
  }
  move(item: Song, delta: 1 | -1) {
    const index = this.items.indexOf(item)
    if (index < 0 || !this.items[index + delta]) return
    this.items.splice(index, 1)
    this.items.splice(index + delta, 0, item)
    this.save()
  }
}
