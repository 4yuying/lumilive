import { ArrowUpRight, MessageCircleMore, X, createElement } from 'lucide'
import { locale, t } from './i18n'
import { createComposer } from './chat-composer'
import { directChat } from './youtube-chat'
import type { AudienceChat } from './audience-chat'
import './live-chat.css'

// Mobile web doesn't support YouTube's embedded live chat.
const desktop = matchMedia('(min-width: 901px) and (min-height: 561px) and (pointer: fine)')

function chatUI(audience: AudienceChat) {
  const toggle = document.createElement('button')
  toggle.id = 'chat-toggle'
  toggle.className = 'round'
  toggle.setAttribute('aria-controls', 'live-chat')
  toggle.append(createElement(MessageCircleMore))

  const open = document.createElement('a')
  open.id = 'chat-open'
  open.className = 'round'
  open.target = '_blank'
  open.rel = 'noopener'
  open.append(createElement(MessageCircleMore), createElement(ArrowUpRight))
  document.querySelector('#settings')!.before(toggle, open)

  const panel = document.createElement('aside')
  panel.id = 'live-chat'
  panel.setAttribute('aria-labelledby', 'chat-title')
  panel.innerHTML = `
    <div class="chat-heading">
      <h2 id="chat-title"></h2>
      <a id="chat-youtube" target="_blank" rel="noopener">YouTube</a>
      <button id="chat-close"></button>
    </div>`
  const heading = panel.querySelector('h2')!
  const youtube = panel.querySelector('a')!
  const close = panel.querySelector('button')!
  const preview = document.createElement('button')
  preview.id = 'chat-preview'
  preview.hidden = directChat
  preview.onclick = () => {
    close.click()
    audience.preview()
  }
  panel.append(preview)
  youtube.append(createElement(ArrowUpRight))
  close.append(createElement(X))
  document.querySelector('#panel')!.after(panel)

  let videoId: string | undefined
  let expanded = false
  let frame: HTMLIFrameElement | undefined
  let composer: ReturnType<typeof createComposer> | undefined
  function render() {
    const embed = !!videoId && desktop.matches
    const available = embed || !!composer
    toggle.hidden = !available
    open.hidden = !videoId || available
    panel.hidden = !available || !expanded
    panel.classList.toggle('compact', !embed)
    if (!embed) {
      frame?.remove()
      frame = undefined
    }
    if (!videoId) return
    heading.textContent = t('直播聊天室')
    preview.textContent = t('試看前排留言') + ' · ' + t('僅在此裝置顯示')
    open.href = youtube.href = 'https://www.youtube.com/watch?v=' + videoId
    open.title = open.ariaLabel = youtube.title = youtube.ariaLabel = t('前往 YouTube 聊天室')
    toggle.ariaExpanded = String(expanded)
    toggle.title = toggle.ariaLabel = expanded ? t('收合聊天室') : t('開啟聊天室')
    close.title = close.ariaLabel = t('收合聊天室')

    // Collapsing the sidebar or changing languages preserves the native chat and any draft.
    if (!panel.hidden && embed && !frame) {
      const url = new URL('https://www.youtube.com/live_chat')
      url.searchParams.set('v', videoId)
      url.searchParams.set('embed_domain', location.hostname)
      url.searchParams.set('hl', locale() === 'zh-Hant' ? 'zh-TW' : locale())
      url.searchParams.set('dark_theme', '1')
      frame = document.createElement('iframe')
      frame.id = 'chat-frame'
      frame.referrerPolicy = 'strict-origin-when-cross-origin'
      frame.src = url.href
      panel.insertBefore(frame, preview)
    }
    if (frame) frame.title = 'YouTube · ' + t('直播聊天室')
    composer?.render()
    if (!panel.hidden) composer?.prepare()
  }
  toggle.onclick = () => {
    expanded = !expanded
    render()
  }
  close.onclick = () => {
    expanded = false
    render()
    toggle.focus({ preventScroll: true })
  }
  function escape(event: KeyboardEvent) {
    if (event.key === 'Escape' && !event.isComposing && !panel.hidden && panel.offsetWidth) close.click()
  }
  panel.addEventListener('keydown', escape)
  desktop.addEventListener('change', render)
  if (import.meta.hot)
    import.meta.hot.dispose(() => {
      desktop.removeEventListener('change', render)
      composer?.dispose()
      toggle.remove()
      open.remove()
      panel.remove()
    })
  return (id: string | undefined, openOnEntry: boolean) => {
    if (id !== videoId) {
      frame?.remove()
      frame = undefined
      composer?.dispose()
      audience.clear()
      composer = id && directChat ? createComposer(id, audience, panel) : undefined
      videoId = id
      expanded = openOnEntry && desktop.matches
    }
    render()
  }
}

let chat: ReturnType<typeof chatUI> | undefined
export function updateChat(audience: AudienceChat, videoId: string | undefined, openOnEntry: boolean) {
  if (videoId && !chat) chat = chatUI(audience)
  chat?.(videoId, openOnEntry)
}
