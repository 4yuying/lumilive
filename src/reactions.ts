import { t } from './i18n'
import type { Cheer, Member } from './room'
import type { Venue } from './venue'

export const reactions: Record<Cheer, { name: string; tone: string; shape: string }> = {
  wave: {
    name: '揮螢光棒',
    tone: 'var(--stick)',
    shape: `
    <g transform="rotate(38 18 18)">
      <rect x="14.5" y="3.5" width="7" height="20" rx="2" fill="currentColor" stroke="white" stroke-width="1.4"/>
      <path d="M16.9 6v14" stroke="white" stroke-linecap="round" stroke-width="2"/>
      <rect x="15.4" y="24" width="5.2" height="9" rx="2" fill="#e3efff"/>
      <path d="M14.5 25h7" stroke="currentColor" stroke-linecap="round" stroke-width="2"/>
    </g>
    <path d="M8 5v6m-3-3h6m15 10v4m-2-2h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  },
  heart: {
    name: '愛心',
    tone: '#ff719e',
    shape: `
    <path d="M18 31C13 27 3 20 3 12.8c0-8.5 10-11 15-4.2 5-6.8 15-4.3 15 4.2C33 20 23 27 18 31Z" fill="currentColor" stroke="#ffd3e3" stroke-width="1.5"/>
    <path d="M7.6 14c-.1-2.9 1.6-4.6 4.2-4.9" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  },
  clap: {
    name: '拍手',
    tone: '#ffbe65',
    shape: `
    <g stroke-width="1.5" stroke-linejoin="round">
      <path d="M14 23 6 12c-1.3-2 .9-4 2.8-2.6l6.4 6.6-3.7-7.6c-.9-2.3 1.7-3.5 3-1.5l5.3 8.2L17.2 8c-.7-2.2 1.8-3.1 2.9-1.2l6.2 11.8c2 3.2 4.3 10-1.6 12.4" fill="#e18b37" stroke="#ffc569"/>
      <path d="M17 32 4.1 21.4C2 19.6 4.1 17 6.3 18.5l6 3.6L5.4 15c-1.7-2 1-4.2 2.7-2.6l7.7 6.6-5.7-7c-1.7-2.3 1.2-4.1 2.9-2.3l6.3 6.6-3.4-5.1c-1.6-2.1.9-4 2.7-2.1l6.7 8.7c-1-5.3 2.6-6.7 3.1-3.4l1.1 8.4C30.2 30.2 23.1 35.3 17 32Z" stroke="#ffdf98" fill="currentColor"/>
      <path d="m24 5 1-3m3 5 3-3m-1 7 4-1" stroke="#ffdd8b" stroke-linecap="round"/>
    </g>`,
  },
  star: {
    name: '星光',
    tone: '#ba9aff',
    shape: `
    <path d="M15 4c1.4 10 3.7 12.1 13 14-9.3 1.8-11.6 4.2-13 14-1.5-9.8-3.7-12.2-13-14C11.3 16.1 13.5 14 15 4Z" stroke="#eee5ff" stroke-width="1.4" fill="currentColor" stroke-linejoin="round"/>
    <path d="M28 1q.6 6 6 6.6-5.4.7-6 6.4-.8-5.7-6-6.4 5.2-.6 6-6.6M27 23q.6 4.5 5 5-4.4.5-5 5-.6-4.5-5-5 4.4-.5 5-5" fill="#f7e6ff"/>`,
  },
}

export const keys = Object.keys(reactions) as Cheer[]
const svg = (kind: Cheer) =>
  '<svg viewBox="0 0 36 36" fill="none" aria-hidden="true">' + reactions[kind].shape + '</svg>'
export const cheerButtons = () =>
  keys
    .map((key, i) => {
      const { name, tone } = reactions[key]
      const hold = key === 'wave' || key === 'clap' ? ' · ' + t('長按可連續應援') : ''
      return `<button data-kind="${key}" aria-label="${t(name)}" aria-keyshortcuts="${i + 1}"
        title="${t(name)} (${i + 1})${hold}" style="--tone:${tone}">
          <span class="bubble">${svg(key)}</span><span>${t(name)}</span>
        </button>`
    })
    .join('')

const fx = document.querySelector<HTMLElement>('#fx')!
const flashes = new WeakMap<HTMLElement, number>()
function effect(node: HTMLElement, poses: Keyframe[], ms: number) {
  if (fx.childElementCount > 64) fx.firstElementChild?.remove()
  fx.append(node)
  node.animate(poses, { duration: ms, easing: 'ease-out' }).onfinish = () => node.remove()
}

// Animate the artwork, keeping the touch target still, including on rapid taps.
function highlight(button: HTMLElement, kind: Cheer, reduce: boolean) {
  clearTimeout(flashes.get(button))
  button.classList.add('flash')
  flashes.set(
    button,
    window.setTimeout(() => button.classList.remove('flash'), 340),
  )
  if (reduce) return
  const art = button.querySelector('svg')!
  const poses = {
    wave: ['rotate(-32deg)', 'rotate(20deg) scale(1.16)', 'rotate(-12deg)'],
    heart: ['scale(.82)', 'scale(1.32)', 'scale(1.05)', 'scale(1.18)'],
    clap: ['rotate(-14deg) scale(1.12)', 'rotate(9deg) scale(.92)', 'rotate(-9deg) scale(1.15)'],
    star: ['rotate(-14deg) scale(.76)', 'rotate(36deg) scale(1.32)', 'rotate(-7deg)'],
  }
  art.getAnimations().forEach((a) => a.cancel())
  art.animate(
    ['none', ...poses[kind], 'none'].map((transform) => ({ transform })),
    {
      duration: kind === 'clap' ? 285 : 405,
      easing: 'ease-out',
    },
  )
}

function bursts(x: number, y: number, kind: 'heart' | 'clap') {
  const clap = kind === 'clap'
  const count = clap ? 7 : 4
  const reach = Math.min(fx.clientWidth * 0.15, 94)
  for (let i = 0; i < count; i++) {
    const item = document.createElement('div')
    const spread = (i / (count - 1)) * 2 - 1
    const size = clap ? 4 : [17, 26, 21, 14][i]
    const rise = clap ? 57 + 34 * (1 - spread * spread) : 100 + (i % 3) * 22
    const shift = (clap ? 0.8 : 1) * reach * spread
    const angle = Math.atan2(shift, rise)
    item.className = clap ? 'pop spark' : 'pop'
    if (!clap) item.innerHTML = svg(kind)
    item.style.cssText = `left:${x}px;top:${y}px;color:${reactions[kind].tone};width:${size}px;height:${clap ? 17 : size}px`
    effect(
      item,
      [
        { transform: 'translate(-50%,0) scale(.2)', opacity: 0 },
        {
          transform: `translate(${shift * 0.42}px,-${rise * 0.36}px) rotate(${angle}rad) scale(1)`,
          opacity: 1,
          offset: 0.32,
        },
        { opacity: 0.9, offset: 0.58 },
        {
          transform: `translate(${shift}px,-${rise}px) rotate(${angle}rad) scale(${clap ? 0.32 : 1.2})`,
          opacity: 0,
        },
      ],
      clap ? 410 : 1000 + i * 80,
    )
  }
}

export function react(venue: Venue | null, person: Member, kind: Cheer, self: boolean, reduce: boolean) {
  if (!reduce) {
    venue?.crowd.cheer(person.seat, kind)
    venue?.lightUp(kind)
  }
  let x: number, y: number
  if (self) {
    const button = document.querySelector<HTMLElement>('[data-kind=' + kind + ']')!
    highlight(button, kind, reduce)
    if (reduce) return
    if (kind === 'wave') {
      venue?.wave(person.color)
      return
    }
    if (kind === 'star') return
    const box = button.getBoundingClientRect()
    const origin = fx.getBoundingClientRect()
    // The vertical action rail on a turned phone has room on its left.
    const dock = button.parentElement!.getBoundingClientRect()
    const rail = dock.height > dock.width
    x = box.width ? box.left + box.width / 2 - origin.left - (rail ? 75 : 0) : origin.width / 2
    // In the two-row layout let the effect emerge just above the track.
    y = !box.width
      ? origin.height * 0.84
      : rail
        ? box.top - origin.top + 46
        : button.closest('footer')!.getBoundingClientRect().top - origin.top - 4
  } else {
    const pos = venue?.seat(person.seat) || { x: 0.5, y: 0.74 }
    x = pos.x * fx.clientWidth
    y = pos.y * fx.clientHeight
    const label = document.createElement('span')
    label.className = 'tag'
    label.textContent = person.name + ' · ' + t(reactions[kind].name)
    label.style.cssText = `left:${x}px;top:${y}px;color:${person.color}`
    effect(
      label,
      [
        { transform: 'translate(-50%,0)' },
        { offset: 0.75, opacity: 1 },
        { transform: reduce ? 'translate(-50%,0)' : 'translate(-50%,-18px)', opacity: 0 },
      ],
      1600,
    )
  }
  if (!reduce && (kind === 'heart' || kind === 'clap')) bursts(x, y, kind)
}
