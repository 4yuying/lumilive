import type { AudienceChat } from './audience-chat'

// Use Google's browser token client. Only the public web client ID belongs
// in a Vite build. An access token never leaves the tab except for Google.
const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()
export const directChat = /^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId ?? '')
const scope = 'https://www.googleapis.com/auth/youtube.force-ssl'

interface Grant {
  access_token?: string
  scope?: string
  expires_in?: number | string
  error?: string
}
interface Identity {
  initTokenClient(options: {
    client_id: string
    scope: string
    include_granted_scopes: boolean
    callback: (response: Grant) => void
    error_callback: (error: { type: string }) => void
  }): { requestAccessToken(options: { prompt: string }): void }
  revoke(token: string, callback: (status: { successful: boolean }) => void): void
}
declare global {
  interface Window {
    google?: { accounts?: { oauth2?: Identity } }
  }
}

export class ChatError extends Error {}
export type GrantSession = { token: string; expires: number }
export type ChatTarget = { chatId: string; channel: string; title: string }

// The entry form can close before the viewer opens chat. Keep its grant
// for one handoff in this show only, including while Google's popup is open.
class EntryAuthorization {
  private videoId = ''
  private generation = 0
  private session?: GrantSession
  private timer?: number

  private clear() {
    this.generation++
    window.clearTimeout(this.timer)
    this.session = undefined
  }

  switchVideo(videoId: string) {
    if (this.videoId === videoId) return false
    this.videoId = videoId
    this.clear()
    return true
  }

  async request(identity: Identity, onExpiry: () => void) {
    this.clear()
    const generation = this.generation
    try {
      const session = await authorize(identity)
      // Going A → B → A must also invalidate a late callback from A.
      if (generation !== this.generation) return false
      this.session = session
      this.timer = window.setTimeout(() => {
        this.clear()
        onExpiry()
      }, Math.max(0, session.expires - Date.now()))
      return true
    } catch (error) {
      if (generation !== this.generation) return false
      throw error
    }
  }

  take(videoId: string) {
    if (this.videoId !== videoId || !this.session) return
    const session = this.session
    this.clear()
    // Background tabs can delay a timer beyond the actual expiry.
    if (session.expires > Date.now()) return session
  }
}
export const entryAuthorization = new EntryAuthorization()

let sdk: Promise<Identity> | undefined
export function loadIdentity() {
  if (!sdk) {
    sdk = new Promise<Identity>((resolve, reject) => {
      const script = document.createElement('script')
      function failed() {
        clearTimeout(timeout)
        script.remove()
        sdk = undefined
        reject(new ChatError('無法載入 Google 登入，請重試。'))
      }
      const timeout = window.setTimeout(failed, 12000)
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.onload = () => {
        clearTimeout(timeout)
        const oauth = window.google?.accounts?.oauth2
        if (oauth) resolve(oauth)
        else failed()
      }
      script.onerror = failed
      document.head.append(script)
    })
  }
  return sdk
}

// Call synchronously inside the click handler so the popup is a user action.
export function authorize(oauth: Identity) {
  return new Promise<GrantSession>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope,
      include_granted_scopes: false,
      callback: (grant) => {
        const ttl = Number(grant.expires_in)
        if (
          grant.error ||
          !grant.access_token ||
          !grant.scope?.split(' ').includes(scope) ||
          !Number.isFinite(ttl) ||
          ttl <= 0
        ) {
          reject(new ChatError('尚未授權 YouTube 發言，沒有送出訊息。'))
          return
        }
        resolve({ token: grant.access_token, expires: Date.now() + ttl * 1000 })
      },
      error_callback: ({ type }) =>
        reject(new ChatError(type === 'popup_closed' ? '已取消登入。' : '請允許 Google 開啟登入視窗。')),
    })
    client.requestAccessToken({ prompt: 'select_account' })
  })
}

export function revoke(session: GrantSession) {
  return new Promise<boolean>((resolve) => {
    const timeout = window.setTimeout(() => resolve(false), 8000)
    window.google?.accounts?.oauth2?.revoke(session.token, (status) => {
      clearTimeout(timeout)
      resolve(status?.successful === true)
    })
  })
}

export const expired = '授權已過期，請重新登入。'
export const ended = '直播已結束，無法再傳訊息。'
export const closed = '這場直播目前未開放聊天室。'
const unknownDelivery = '無法確認是否送達，請先查看 YouTube 聊天室。'

function apiFailure(status: number, reason: string, sending: boolean) {
  if (status === 401) return expired
  if (reason === 'liveChatEnded') return ended
  if (reason === 'liveChatDisabled' || reason === 'liveChatNotFound') return closed
  if (reason === 'youtubeSignupRequired') return '請先在 YouTube 建立頻道。'
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded')
    return '本站的 YouTube 配額已用完，請到 YouTube 發言。'
  if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded' || status === 429)
    return '傳送太頻繁，請稍後再試。'
  if (status === 403) return '目前無法發言，請在 YouTube 確認頻道權限與聊天限制。'
  if (sending && status === 400) return 'YouTube 未接受訊息，請修改內容後再試。'
  return sending ? unknownDelivery : '無法連線至 YouTube，請重試。'
}

async function request<T>(
  session: GrantSession,
  signal: AbortSignal,
  path: string,
  query: Record<string, string>,
  message?: object,
): Promise<T> {
  if (session.expires <= Date.now()) throw new ChatError(expired)
  const url = new URL('https://youtube.googleapis.com/youtube/v3/' + path)
  url.search = new URLSearchParams(query).toString()
  signal.throwIfAborted()
  const timeout = new AbortController()
  const abort = () => timeout.abort()
  const timer = window.setTimeout(abort, 12000)
  signal.addEventListener('abort', abort, { once: true })
  try {
    const response = await fetch(url, {
      method: message ? 'POST' : 'GET',
      signal: timeout.signal,
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + session.token,
        ...(message && { 'Content-Type': 'application/json' }),
      },
      body: message ? JSON.stringify(message) : undefined,
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) {
      const reason = data?.error?.errors?.[0]?.reason
      throw new ChatError(apiFailure(response.status, reason, !!message))
    }
    return data
  } catch (error) {
    if (error instanceof ChatError) throw error
    // A network failure after a write is ambiguous. Never resend it automatically.
    throw new ChatError(apiFailure(0, '', !!message))
  } finally {
    window.clearTimeout(timer)
    signal.removeEventListener('abort', abort)
  }
}

export async function channelName(session: GrantSession, signal: AbortSignal) {
  const result = await request<{ items?: { snippet: { title: string } }[] }>(session, signal, 'channels', {
    mine: 'true',
    part: 'snippet',
    fields: 'items(snippet(title))',
  })
  const name = result.items?.[0]?.snippet.title
  if (!name) throw new ChatError('請先在 YouTube 建立頻道。')
  return name
}

interface Video {
  id: string
  snippet: { channelTitle: string; title: string; liveBroadcastContent: string }
  liveStreamingDetails?: { activeLiveChatId?: string; actualEndTime?: string }
}
export async function liveTarget(
  session: GrantSession,
  signal: AbortSignal,
  videoId: string,
): Promise<ChatTarget> {
  const result = await request<{ items?: Video[] }>(session, signal, 'videos', {
    id: videoId,
    part: 'snippet,liveStreamingDetails',
    fields:
      'items(id,snippet(channelTitle,title,liveBroadcastContent),liveStreamingDetails(activeLiveChatId,actualEndTime))',
  })
  const video = result.items?.find((item) => item.id === videoId)
  const details = video?.liveStreamingDetails
  if (details?.actualEndTime) throw new ChatError(ended)
  if (video?.snippet.liveBroadcastContent === 'upcoming') throw new ChatError('直播還沒開始。')
  if (!video || !details?.activeLiveChatId) throw new ChatError(closed)
  return { chatId: details.activeLiveChatId, channel: video.snippet.channelTitle, title: video.snippet.title }
}

export async function sendMessage(
  session: GrantSession,
  signal: AbortSignal,
  videoId: string,
  target: ChatTarget,
  text: string,
) {
  // A persistent broadcast can switch chat IDs while someone is typing.
  // Require a new user action if the destination has changed.
  const current = await liveTarget(session, signal, videoId)
  if (current.chatId !== target.chatId) throw new ChatError(closed)
  const result = await request<{ id?: string }>(
    session,
    signal,
    'liveChat/messages',
    { part: 'id,snippet', fields: 'id' },
    {
      snippet: {
        liveChatId: target.chatId,
        type: 'textMessageEvent',
        textMessageDetails: { messageText: text },
      },
    },
  )
  if (!result.id) throw new ChatError(unknownDelivery)
  return result.id
}

interface ChatItem {
  id: string
  snippet: {
    type: string
    publishedAt: string
    displayMessage?: string
    userBannedDetails?: { bannedUserDetails?: { channelId?: string } }
  }
  authorDetails?: { channelId: string; displayName: string }
}
interface ChatPage {
  items?: ChatItem[]
  nextPageToken?: string
  pollingIntervalMillis?: number
  offlineAt?: string
}

// Read with the same user grant. No chat scraping, venue relay or API key.
export function watchChat(
  session: GrantSession,
  chatId: string,
  audience: AudienceChat,
  stopped: (reason: string) => void,
) {
  const controller = new AbortController()
  const { signal } = controller
  let token = ''
  let timer: number | undefined
  let nextRead = 0
  let reading = false
  function schedule() {
    window.clearTimeout(timer)
    if (!signal.aborted && !document.hidden && !reading)
      timer = window.setTimeout(read, Math.max(0, nextRead - Date.now()))
  }
  async function read() {
    if (document.hidden || signal.aborted || reading) return
    reading = true
    try {
      const page = await request<ChatPage>(session, signal, 'liveChat/messages', {
        part: 'id,snippet,authorDetails',
        liveChatId: chatId,
        maxResults: '200',
        fields:
          'nextPageToken,pollingIntervalMillis,offlineAt,items(id,snippet(type,publishedAt,displayMessage,userBannedDetails(bannedUserDetails(channelId))),authorDetails(channelId,displayName))',
        ...(token && { pageToken: token }),
      })
      if (signal.aborted) return
      if (page.offlineAt) throw new ChatError(ended)
      if (!page.nextPageToken) throw new ChatError(closed)
      token = page.nextPageToken
      nextRead = Date.now() + Math.max(6000, page.pollingIntervalMillis || 0)
      for (const { id, snippet, authorDetails } of page.items ?? []) {
        if (snippet.type === 'tombstone') audience.remove(id)
        if (snippet.type === 'userBannedEvent')
          audience.remove(undefined, snippet.userBannedDetails?.bannedUserDetails?.channelId)
        if (
          snippet.type === 'textMessageEvent' &&
          id &&
          authorDetails?.displayName &&
          snippet.displayMessage &&
          Date.parse(snippet.publishedAt) > Date.now() - 30000
        ) {
          audience.show({
            id,
            authorId: authorDetails.channelId,
            author: authorDetails.displayName,
            text: snippet.displayMessage,
          })
        }
      }
    } catch (error) {
      if (!signal.aborted) stopped(error instanceof ChatError ? error.message : closed)
      return
    } finally {
      reading = false
    }
    schedule()
  }
  document.addEventListener('visibilitychange', schedule, { signal })
  schedule()
  return () => {
    controller.abort()
    window.clearTimeout(timer)
  }
}
