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
      <path class="rear-hand" d="M14 23 6 12c-1.3-2 .9-4 2.8-2.6l6.4 6.6-3.7-7.6c-.9-2.3 1.7-3.5 3-1.5l5.3 8.2L17.2 8c-.7-2.2 1.8-3.1 2.9-1.2l6.2 11.8c2 3.2 4.3 10-1.6 12.4" fill="#e18b37" stroke="#ffc569"/>
      <path d="M17 32 4.1 21.4C2 19.6 4.1 17 6.3 18.5l6 3.6L5.4 15c-1.7-2 1-4.2 2.7-2.6l7.7 6.6-5.7-7c-1.7-2.3 1.2-4.1 2.9-2.3l6.3 6.6-3.4-5.1c-1.6-2.1.9-4 2.7-2.1l6.7 8.7c-1-5.3 2.6-6.7 3.1-3.4l1.1 8.4C30.2 30.2 23.1 35.3 17 32Z" stroke="#ffdf98" fill="currentColor"/>
      <path class="impact" d="m24 5 1-3m3 5 3-3m-1 7 4-1" stroke="#ffdd8b" stroke-linecap="round"/>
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
          <span class="bubble">${svg(key)}</span><span>${t(name)}</span><kbd aria-hidden="true">${i + 1}</kbd>
        </button>`
    })
    .join('')

const fx = document.querySelector<HTMLElement>('#fx')!
const flashes = new WeakMap<HTMLElement, number>()
function showTag(node: HTMLElement, reduce: boolean) {
  // A busy room can have many remote guests cheering on the same beat.
  if (fx.childElementCount > 32) fx.querySelector('.tag')?.remove()
  fx.append(node)
  if (reduce) {
    window.setTimeout(() => node.remove(), 1600)
    return
  }
  node.animate(
    [
      { transform: 'translate(-50%,0)' },
      { offset: 0.75, opacity: 1 },
      { transform: 'translate(-50%,-18px)', opacity: 0 },
    ],
    { duration: 1600, easing: 'ease-out' },
  ).onfinish = () => node.remove()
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
    wave: ['rotate(-66deg)', 'rotate(12deg) scale(1.19)', 'rotate(-25deg)', 'rotate(7deg)'],
    heart: ['scale(.84)', 'scale(1.34)', 'scale(.97)', 'scale(1.17)'],
    clap: ['rotate(-9deg)', 'rotate(8deg) scale(1.21)', 'rotate(-5deg) scale(.97)'],
    star: ['rotate(-18deg) scale(.72)', 'rotate(28deg) scale(1.34)', 'rotate(-7deg)'],
  }
  const duration = { wave: 505, heart: 490, clap: 295, star: 440 }[kind]
  for (const anim of art.getAnimations({ subtree: true })) anim.cancel()
  art.animate(['none', ...poses[kind], 'none'].map((transform) => ({ transform })), {
    duration,
    easing: 'cubic-bezier(.24,.03,.27,1)',
  })
  if (kind === 'clap') {
    art.querySelector('.rear-hand')!.animate(
      { transform: ['none', 'rotate(26deg)', 'rotate(-8deg)', 'rotate(12deg)', 'none'] },
      { duration },
    )
    art.querySelector('.impact')!.animate({ opacity: [0, 0, 1, 0.3, 1] }, { duration })
  }
}

export function react(venue: Venue | null, person: Member, kind: Cheer, self: boolean, reduce: boolean) {
  if (!reduce) {
    venue?.crowd.cheer(person.seat, kind)
    venue?.lightUp(kind, self)
  }
  if (self) {
    const button = document.querySelector<HTMLElement>('[data-kind=' + kind + ']')!
    highlight(button, kind, reduce)
    if (reduce) return
    if (kind === 'wave') venue?.wave()
  } else {
    const pos = venue?.seat(person.seat) || { x: 0.5, y: 0.74 }
    const x = pos.x * fx.clientWidth
    const y = pos.y * fx.clientHeight
    const label = document.createElement('span')
    label.className = 'tag'
    label.textContent = person.name + ' · ' + t(reactions[kind].name)
    label.style.cssText = `left:${x}px;top:${y}px;color:${person.color}`
    showTag(label, reduce)
  }
}
