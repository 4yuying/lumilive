import { createElement, MessageCircleMore, SendHorizontal, Smile, ArrowUpRight, X } from 'lucide'
import { locale, t } from './i18n'
import type { AudienceChat } from './audience-chat'
import {
  authorize,
  channelName,
  ChatError,
  closed,
  ended,
  entryAuthorization,
  expired,
  liveTarget,
  loadIdentity,
  revoke,
  sendMessage,
  watchChat,
  type ChatTarget,
  type GrantSession,
} from './youtube-chat'

// One composer per video. Locale, rotation and sidebar changes keep the draft,
// but a new broadcast must never inherit the last one's destination or message.
export function createComposer(videoId: string, audience: AudienceChat, panel: HTMLElement) {
  const root = document.createElement('section')
  root.id = 'direct-chat'
  root.innerHTML = `
    <div id="chat-connect">
      <p id="chat-intro"></p>
      <button id="chat-login" class="chat-action"></button>
      <p id="chat-consent"></p>
    </div>
    <div id="chat-user" hidden>
      <div class="chat-row" id="chat-identity">
        <strong id="chat-author" dir="auto"></strong>
        <button id="chat-revoke"></button>
      </div>
      <button id="chat-refresh" class="chat-action"></button>
      <label id="chat-feed"><span></span><input type="checkbox" id="chat-bubbles" class="switch" checked></label>
      <p id="chat-feed-note" role="status"></p>
      <div id="chat-draft" hidden>
        <a id="chat-target" dir="auto" target="_blank" rel="noopener"></a>
        <div class="chat-entry">
          <input id="chat-text" type="text" dir="auto" autocomplete="off" enterkeyhint="send"
            aria-describedby="chat-target chat-length">
          <a id="chat-member-emoji" target="_blank" rel="noopener"></a>
        </div>
        <div class="chat-row">
          <small id="chat-length"></small>
          <button id="chat-send" class="chat-action"><span></span></button>
        </div>
      </div>
    </div>
    <button id="chat-back" class="round"></button>
    <p id="chat-status" role="status" aria-live="polite"></p>
    <a id="chat-permissions" hidden href="https://myaccount.google.com/permissions" target="_blank" rel="noopener"></a>`
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  const login = find<HTMLButtonElement>('#chat-login')
  const disconnect = find<HTMLButtonElement>('#chat-revoke')
  const refresh = find<HTMLButtonElement>('#chat-refresh')
  const targetLink = find<HTMLAnchorElement>('#chat-target')
  const emoji = find<HTMLAnchorElement>('#chat-member-emoji')
  emoji.append(createElement(Smile), createElement(ArrowUpRight))
  const input = find<HTMLInputElement>('#chat-text')
  const send = find<HTMLButtonElement>('#chat-send')
  const status = find('#chat-status')
  const counter = find('#chat-length')
  const permissions = find('#chat-permissions')
  const bubbles = find<HTMLInputElement>('#chat-bubbles')
  const back = find<HTMLButtonElement>('#chat-back')
  back.append(createElement(X))
  const reply = document.createElement('button')
  reply.id = 'chat-reply'
  reply.style.setProperty('--tone', '#a4e9ff')
  reply.innerHTML = '<span class="bubble"></span><span></span>'
  reply.firstElementChild!.append(createElement(MessageCircleMore))
  const footer = document.querySelector('footer')!
  send.prepend(createElement(SendHorizontal))
  targetLink.href = 'https://www.youtube.com/watch?v=' + videoId
  emoji.href = targetLink.href

  const controller = new AbortController()
  const { signal } = controller
  let sdk: Awaited<ReturnType<typeof loadIdentity>> | undefined
  let grant: GrantSession | undefined
  let name = ''
  let target: ChatTarget | undefined
  let timer: number | undefined
  let busy = ''
  let feedback = ''
  let failed = false
  let inline = false
  let stopReading: (() => void) | undefined
  let feedError = ''

  function updateSend() {
    const length = Array.from(input.value).length
    counter.textContent = length + ' / 200'
    counter.classList.toggle('error', length > 200)
    send.disabled = !!busy || !target || !input.value.trim() || length > 200
    input.readOnly = !!busy
  }
  function render() {
    if (inline && !target && panel.hidden) {
      inline = false
      document.getElementById('chat-toggle')?.click()
    }
    const inVenue = !!target && panel.hidden
    if (!inVenue) inline = false
    const host = inline ? footer : panel
    if (root.parentElement !== host) host.append(root)
    if (inVenue && !reply.isConnected) document.querySelector('#cheers')!.append(reply)
    if (!inVenue) reply.remove()
    reply.title = reply.ariaLabel = t('在觀眾席發言')
    reply.lastElementChild!.textContent = t('發言')
    back.title = back.ariaLabel = t('返回應援')
    find('#chat-feed').hidden = !target
    find('#chat-feed span').textContent = t('顯示前排留言')
    find('#chat-feed-note').textContent = t(feedError)
    find('#chat-connect').hidden = !!grant
    find('#chat-user').hidden = !grant
    find('#chat-intro').textContent = t('在前排看留言，用自己的 YouTube 頻道公開發言。')
    login.textContent = t(!sdk && failed ? '重試' : '使用 Google 登入')
    find('#chat-consent').innerHTML = t(
      '登入即同意{0}與{1}。',
      '<a target="_blank" rel="noopener" href="/privacy.html#' + locale() + '">' + t('隱私權政策') + '</a>',
      '<a target="_blank" rel="noopener" href="https://www.youtube.com/t/terms">' +
        t('YouTube 服務條款') +
        '</a>',
    )
    const author = find('#chat-author')
    author.title = author.textContent = name || t('已連結 Google 帳戶')
    disconnect.textContent = t('解除授權')
    refresh.textContent = t('重新確認直播')
    refresh.hidden = !!target || !!busy
    login.disabled = disconnect.disabled = !!busy
    find('#chat-draft').hidden = !target
    emoji.title = t('前往 YouTube 使用會員表情')
    emoji.setAttribute('aria-label', emoji.title)
    targetLink.title = target ? target.channel + ' · ' + target.title : ''
    targetLink.textContent = target
      ? inline
        ? name + ' → YouTube · ' + target.channel
        : t('傳送至 {0} 的聊天室', target.channel)
      : ''
    input.ariaLabel = input.placeholder = t('輸入公開訊息')
    find('#chat-send span').textContent = t('公開傳送')
    permissions.textContent = t('前往 Google 管理授權')
    status.textContent = t(busy || feedback)
    status.classList.toggle('error', failed)
    updateSend()
  }
  function stopFeed() {
    stopReading?.()
    stopReading = undefined
    feedError = ''
    audience.clear()
  }
  function startFeed() {
    stopFeed()
    if (!grant || !target || !bubbles.checked) return
    stopReading = watchChat(grant, target.chatId, audience, (reason) => {
      stopFeed()
      if (reason === expired || reason === ended || reason === closed) {
        target = undefined
        if (reason === expired) reset()
        failed = true
        feedback = reason
      } else {
        bubbles.checked = false
        feedError = reason
      }
      render()
    })
  }
  bubbles.onchange = () => {
    startFeed()
    render()
  }
  reply.onclick = () => {
    inline = true
    render()
    input.focus({ preventScroll: true })
  }
  back.onclick = () => {
    inline = false
    render()
    reply.focus({ preventScroll: true })
  }
  root.onkeydown = (event) => {
    if (inline && event.key === 'Escape' && !event.isComposing) {
      event.stopPropagation()
      back.click()
    }
  }
  function reset() {
    stopFeed()
    window.clearTimeout(timer)
    grant = target = undefined
    name = ''
  }
  async function run(label: string, task: () => Promise<void>) {
    if (busy || signal.aborted) return
    busy = label
    feedback = ''
    failed = false
    render()
    try {
      await task()
    } catch (error) {
      if (signal.aborted) return
      failed = true
      feedback = error instanceof ChatError ? error.message : '無法連線至 YouTube，請重試。'
      if (feedback === expired) reset()
      if (feedback === closed || feedback === ended) {
        stopFeed()
        target = undefined
      }
    } finally {
      busy = ''
      if (!signal.aborted) render()
    }
  }
  function expire() {
    if (!grant || signal.aborted) return
    if (busy) {
      timer = window.setTimeout(expire, 1000)
      return
    }
    reset()
    feedback = expired
    failed = true
    render()
  }
  async function check() {
    if (!grant) return
    if (!name) name = await channelName(grant, signal)
    if (signal.aborted) return
    const chat = await liveTarget(grant, signal, videoId)
    if (signal.aborted) return
    target = chat
    startFeed()
  }
  function prepare() {
    if (busy) return
    const entry = entryAuthorization.session
    if (entry) {
      delete entryAuthorization.session
      if (entry.expires > Date.now()) {
        grant = entry
        window.clearTimeout(timer)
        timer = window.setTimeout(expire, entry.expires - Date.now())
        name = ''
        target = undefined
        stopFeed()
        void run('確認直播中…', check)
        return
      }
    }
    if (sdk) return
    void run('載入 Google 登入…', async () => {
      sdk = await loadIdentity()
    })
  }
  login.onclick = () => {
    if (!sdk) return prepare()
    const identity = sdk
    void run('等待 Google 授權…', async () => {
      const session = await authorize(identity)
      if (signal.aborted) return
      grant = session
      timer = window.setTimeout(expire, Math.max(0, session.expires - Date.now()))
      permissions.hidden = true
      busy = '確認直播中…'
      render()
      await check()
    })
  }
  refresh.onclick = () => void run('確認直播中…', check)
  disconnect.onclick = () => {
    if (!grant) return
    const session = grant
    void run('解除授權中…', async () => {
      reset()
      input.value = ''
      const done = await revoke(session).catch(() => false)
      feedback = done ? '已解除授權。' : '已在此登出，請到 Google 確認是否已解除授權。'
      permissions.hidden = done
      failed = !done
    })
  }
  input.oninput = () => {
    if (!busy && feedback) {
      status.textContent = feedback = ''
      failed = false
    }
    updateSend()
  }
  input.onkeydown = (event) => {
    if (
      event.key === 'Enter' &&
      !event.isComposing &&
      event.keyCode !== 229 &&
      !event.repeat &&
      !event.shiftKey
    ) {
      event.preventDefault()
      send.click()
    }
  }
  send.onclick = () => {
    if (!grant || !target || send.disabled || !input.value.trim()) return
    const message = input.value
    const session = grant
    const destination = target
    void run('傳送中…', async () => {
      const id = await sendMessage(session, signal, videoId, destination, message)
      if (signal.aborted) return
      input.value = ''
      feedback = '已送至 YouTube 聊天室。'
      if (target === destination && bubbles.checked) {
        if (!inline && panel.classList.contains('compact') && !panel.hidden) {
          panel.querySelector<HTMLButtonElement>('#chat-close')?.click()
        }
        audience.show({ id, author: name, text: message, mine: true })
      }
    })
  }
  render()
  return {
    root,
    render,
    prepare,
    dispose() {
      controller.abort()
      reset()
      input.value = ''
      reply.remove()
      root.remove()
    },
  }
}
