import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Isolate the entire flow from Google, including on a machine with a real client ID.
// The mock exists in this test only. No production query parameter enables it.
const fakeId = '123-demo.apps.googleusercontent.com'
const scope = 'https://www.googleapis.com/auth/youtube.force-ssl'
const server = await createServer({
  envDir: false,
  define: { 'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(fakeId) },
  server: { host: 'localhost', port: 0, open: false },
})
await server.listen()
const origin = 'http://localhost:' + server.httpServer.address().port
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--mute-audio', '--enable-unsafe-swiftshader'],
})
const errors = []
const writes = []
let state = 'live'
let chatId = 'room-A'
let requests = 0
let logins = 0
let sdkFailures = 0
let reads = 0
let receivedEcho = false
const sdk = `
  window.google = { accounts: { oauth2: {
    initTokenClient(options) {
      window.options = options
      return { requestAccessToken(config) {
        window.promptOptions = config
        if (window.auth === 'defer') return
        if (window.auth === 'cancel') options.error_callback({ type: 'popup_closed' })
        else if (window.auth === 'refuse') options.callback({error: 'access_denied'})
        else if (window.auth === 'partial') options.callback({scope: 'other', access_token: 'unused', expires_in: 3600})
        else options.callback({ access_token: window.token || 'fixture-grant', expires_in: window.ttl || 3600, scope: options.scope })
      }}
    },
    revoke(access, done) { window.revoked = access; done({successful: !window.failRevoke}) }
  } } }
`
async function visit(width, height, phone = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    if (url.origin === origin) {
      if (req.headers().authorization || req.postData()?.includes('fixture-grant'))
        errors.push('Token sent to venue')
      return route.continue()
    }
    if (url.href === 'https://accounts.google.com/gsi/client') {
      logins++
      if (sdkFailures > 0) {
        sdkFailures--
        return route.abort()
      }
      return route.fulfill({ contentType: 'text/javascript', body: sdk })
    }
    if (url.origin === 'https://www.youtube.com') {
      if (req.method() !== 'GET') errors.push('Unexpected YouTube write')
      if (req.resourceType() === 'script') return route.fulfill({ contentType: 'text/javascript', body: '' })
      return route.fulfill({
        contentType: 'text/html',
        body: '<meta charset="utf-8"><body style="background:#101020;color:#a7a5c4;font:15px sans-serif">YouTube · 測試畫面</body>',
      })
    }
    if (url.origin !== 'https://youtube.googleapis.com') {
      errors.push('Unexpected external host ' + url.origin)
      return route.abort()
    }
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'content-type, authorization',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    }
    if (req.method() === 'OPTIONS') return route.fulfill({ headers, status: 204 })
    requests++
    const other = req.headers().authorization === 'Bearer fixture-grant-2'
    if ((!other && req.headers().authorization !== 'Bearer fixture-grant') || url.search.includes('fixture-grant'))
      errors.push('Invalid auth')
    const respond = (json, status = 200) => route.fulfill({ status, json, headers })
    const failure = (status, reason) => respond({ error: { errors: [{ reason }] } }, status)
    if (url.pathname === '/youtube/v3/channels' && req.method() === 'GET') {
      if (url.searchParams.get('mine') !== 'true') errors.push('Wrong channel request')
      const title = other ? 'Mio' : 'Lumi · 測試頻道'
      return respond({ items: state === 'missing' ? [] : [{ snippet: { title } }] })
    }
    if (url.pathname === '/youtube/v3/videos' && req.method() === 'GET') {
      const id = url.searchParams.get('id')
      if (id !== 'DD882w-CWFI') errors.push('Wrong video')
      if (state === 'unauthorized') return failure(401, 'authError')
      if (state === 'quota') return failure(403, 'quotaExceeded')
      const details =
        state === 'ended'
          ? { actualEndTime: '2026-01-01T00:00:00Z' }
          : state === 'upcoming' || state === 'closed'
            ? {}
            : { activeLiveChatId: chatId }
      return respond({
        items: [
          {
            id,
            snippet: {
              channelTitle: '音ノ乃のの / NononoNono',
              title: '測試直播',
              liveBroadcastContent: state,
            },
            liveStreamingDetails: details,
          },
        ],
      })
    }
    if (url.pathname === '/youtube/v3/liveChat/messages' && req.method() === 'GET') {
      reads++
      if (!['room-A', 'room-B'].includes(url.searchParams.get('liveChatId'))) errors.push('Wrong chat')
      const item = (id, displayName, displayMessage, age = 0) => ({
        id,
        authorDetails: { channelId: 'user-' + id, displayName },
        snippet: {
          type: 'textMessageEvent',
          publishedAt: new Date(Date.now() - age).toISOString(),
          displayMessage,
        },
      })
      if (url.searchParams.has('pageToken') && writes.length === 1) {
        receivedEcho = true
        return respond({
          nextPageToken: 'page-' + reads,
          pollingIntervalMillis: 7000,
          items: [item('test-message-1', 'Lumi · 測試頻道', '加油 🌟')],
        })
      }
      return respond({
        nextPageToken: 'page-' + reads,
        pollingIntervalMillis: 6500,
        items: [
          item('old', 'Old', 'Stale', 120000),
          item('removed', 'Removed', 'Removed'),
          { id: 'removed', snippet: { type: 'tombstone' } },
          item('m1', '星野', '好好聽！🎵'),
          item('m1', '星野', '好好聽！🎵'),
          item('m2', 'Luna', '🩵 🩵 🩵'),
          item('m3', 'Demo', '<b>Encore!</b>'),
        ],
      })
    }
    if (url.pathname === '/youtube/v3/liveChat/messages' && req.method() === 'POST') {
      if (!url.searchParams.get('part').split(',').includes('snippet')) errors.push('Missing snippet')
      writes.push(req.postDataJSON())
      if (state === 'uncertain') return route.abort()
      if (state === 'limited') return failure(403, 'rateLimitExceeded')
      if (state === 'restricted') return failure(403, 'forbidden')
      if (state === 'endedAtSend') return failure(403, 'liveChatEnded')
      return respond({ id: 'test-message-' + writes.length })
    }
    errors.push('Unexpected API request ' + url.pathname)
    return route.abort()
  })
  await page.goto(origin + '/#DD882w-CWFI', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#chat-toggle')
  return page
}
async function status(page, expected) {
  await page.locator('#chat-status').filter({ hasText: expected }).waitFor()
}
async function afterChatHidden(page) {
  // Let Chromium update the hit-test region where the chat iframe was.
  await page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done))),
  ))
}
async function checkLayout(page) {
  await page.waitForFunction(() => {
    const screen = document.querySelector('#ytstage').getBoundingClientRect()
    const panel = document.querySelector('#live-chat').getBoundingClientRect()
    const host = document.querySelector('#venue').getBoundingClientRect()
    return (
      Math.abs(screen.left + screen.right - host.width) <= 1 &&
      screen.width >= 200 &&
      screen.height >= 200 &&
      screen.bottom <= host.bottom + 1 &&
      screen.right <= host.right + 1 &&
      (screen.bottom <= panel.top + 1 || screen.right <= panel.left + 1) &&
      panel.right <= innerWidth + 1 &&
      panel.bottom <= innerHeight + 1
    )
  })
  assert.ok(await page.locator('#live-chat').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
}
try {
  sdkFailures = 1
  const a = await visit(1360, 858)
  assert.equal(await a.isVisible('#live-chat'), false)
  await a.click('#chat-toggle')
  await status(a, '無法載入')
  await a.click('#chat-login')
  await a.locator('#chat-login:not(:disabled)').waitFor()
  assert.equal(logins, 2)
  assert.equal(requests, 0)
  for (const auth of ['cancel', 'refuse', 'partial']) {
    await a.evaluate((value) => (window.auth = value), auth)
    await a.click('#chat-login')
    await status(a, auth === 'cancel' ? '已取消' : '尚未授權')
  }
  assert.equal(requests, 0)
  await a.evaluate(() => (window.auth = 'ok'))
  await a.click('#chat-login')
  await a.waitForSelector('#chat-text')
  assert.deepEqual(
    await a.evaluate(() => [
      window.options.scope,
      window.options.client_id,
      window.options.include_granted_scopes,
      window.promptOptions.prompt,
    ]),
    [scope, fakeId, false, 'select_account'],
  )
  assert.equal(await a.textContent('#chat-author'), 'Lumi · 測試頻道')
  assert.match(await a.textContent('#chat-target'), /NononoNono/)
  await checkLayout(a)
  await a.locator('.remark').filter({ hasText: '好好聽' }).waitFor()
  await a.locator('.remark').filter({ hasText: '<b>Encore!</b>' }).waitFor()
  assert.equal(await a.locator('.remark').count(), 3)
  assert.equal(await a.locator('.remark b').count(), 0)
  assert.equal(await a.locator('.remark').filter({ hasText: '好好聽' }).count(), 1)
  const inside = await a.evaluate(() => {
    const frame = document.getElementById('ytstage').getBoundingClientRect()
    const cards = Array.from(document.querySelectorAll('.remark'), (el) => el.getBoundingClientRect())
    return cards.every(
      (c, i) => c.y >= frame.bottom && c.bottom < innerHeight && (!i || cards[i - 1].right < c.left),
    )
  })
  assert.ok(inside)
  await a.click('#chat-bubbles')
  assert.equal(await a.locator('.remark').count(), 0)
  await a.click('#chat-bubbles')
  const text = a.locator('#chat-text')
  const send = a.locator('#chat-send')
  await text.fill('   ')
  assert.ok(await send.isDisabled())
  await text.fill('✨'.repeat(201))
  assert.ok(await send.isDisabled())
  await text.fill('🎵'.repeat(200))
  assert.ok(await send.isEnabled())
  await text.fill('加油 🌟')
  await text.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  await text.dispatchEvent('keydown', { key: 'Enter', repeat: true })
  assert.equal(writes.length, 0)
  await a.click('#chat-close')
  await a.click('#chat-reply')
  assert.ok(await a.isVisible('footer #chat-text'))
  const emoji = a.locator('#chat-member-emoji')
  assert.ok(await emoji.isVisible())
  assert.equal(await emoji.getAttribute('href'), await a.getAttribute('#chat-target', 'href'))
  assert.equal(await emoji.getAttribute('target'), '_blank')
  await a.click('#chat-back')
  await a.click('#chat-toggle')
  assert.equal(await text.inputValue(), '加油 🌟')
  for (const [code, caption] of [
    ['ja', '公開で送信'],
    ['en', 'Send publicly'],
    ['ko', '공개 전송'],
    ['zh-Hant', '公開傳送'],
  ]) {
    await a.click('#settings')
    await a.selectOption('#language', code)
    await afterChatHidden(a)
    await a.click('#close')
    await a.locator('#panel').waitFor({ state: 'hidden' })
    assert.equal(await send.textContent(), caption)
    assert.equal(await text.inputValue(), '加油 🌟')
  }
  await send.evaluate((el) => {
    el.click()
    el.click()
  })
  await status(a, '已送至')
  await a.locator('.remark.mine').filter({ hasText: '加油' }).waitFor()
  assert.deepEqual(writes, [
    {
      snippet: {
        liveChatId: 'room-A',
        type: 'textMessageEvent',
        textMessageDetails: { messageText: '加油 🌟' },
      },
    },
  ])
  assert.equal(await text.inputValue(), '')
  if (!receivedEcho) {
    await a.waitForResponse((response) => response.url().includes('pageToken='))
  }
  assert.ok(receivedEcho)
  await a.waitForTimeout(350)
  assert.equal(await a.locator('.remark:not(.mine)').filter({ hasText: '加油' }).count(), 0)
  for (const [mode, reason] of [
    ['limited', '太頻繁'],
    ['restricted', '聊天限制'],
    ['uncertain', '無法確認'],
    ['endedAtSend', '已結束'],
  ]) {
    state = mode
    const before = writes.length
    await text.fill('保留草稿')
    await text.press('Enter')
    await status(a, reason)
    assert.equal(writes.length, before + 1)
    assert.equal(await text.inputValue(), '保留草稿')
  }
  const before = writes.length
  for (const [mode, reason] of [
    ['ended', '已結束'],
    ['upcoming', '還沒開始'],
    ['closed', '未開放'],
    ['quota', '配額'],
  ]) {
    state = mode
    await a.click('#chat-refresh')
    await status(a, reason)
    assert.equal(await text.isVisible(), false)
  }
  state = 'live'
  await a.click('#chat-refresh')
  await text.waitFor()
  chatId = 'room-B'
  await send.click()
  await status(a, '未開放')
  assert.equal(writes.length, before)
  state = 'unauthorized'
  await a.click('#chat-refresh')
  await status(a, '過期')
  assert.ok(await a.isVisible('#chat-login'))
  assert.equal(await text.inputValue(), '')
  state = 'missing'
  await a.click('#chat-login')
  await status(a, '建立頻道')
  await a.click('#chat-revoke')
  await status(a, '已解除授權')
  assert.equal(await a.evaluate(() => window.revoked), 'fixture-grant')
  assert.ok(
    await a.evaluate(
      () =>
        ![localStorage, sessionStorage].some((storage) => JSON.stringify(storage).includes('fixture-grant')),
    ),
  )
  state = 'live'
  await a.evaluate(() => (window.ttl = 0.3))
  await a.click('#chat-login')
  await status(a, '過期')
  assert.equal(await text.isVisible(), false)
  await a.close()
  console.log(
    'Google consent, channel checks, IME, draft retention, language switch, double send, errors, stream changes and revocation passed.',
  )
  const b = await visit(390, 844, true)
  assert.equal(await b.isVisible('#live-chat'), false)
  assert.equal(await b.locator('#chat-frame').count(), 0)
  const player = await b.locator('#ytstage').elementHandle()
  await b.tap('#chat-toggle')
  await b.tap('#chat-login')
  await b.fill('#chat-text', '手機測試')
  for (const [width, height] of [
    [390, 844],
    [390, 398],
    [320, 272],
    [844, 390],
    [320, 568],
    [667, 375],
    [375, 667],
    [430, 932],
    [912, 1368],
  ]) {
    await b.setViewportSize({ width, height })
    await checkLayout(b)
    if (width < 480 && height < 520) {
      for (const selector of ['#chat-text', '#chat-send', '#chat-close']) {
        const box = await b.locator(selector).boundingBox()
        assert.ok(box && box.y >= 200 && box.y + box.height <= height &&
          box.x >= 0 && box.x + box.width <= width, selector + ' stays reachable above the keyboard')
      }
    }
    assert.ok(await b.isVisible('#chat-member-emoji'))
    assert.equal(await b.inputValue('#chat-text'), '手機測試')
    assert.ok(await player.evaluate((el) => el.isConnected))
  }
  await b.tap('#chat-send')
  await b.locator('.remark.mine').filter({ hasText: '手機測試' }).waitFor()
  assert.equal(writes.length, before + 1)
  assert.equal(writes.at(-1).snippet.textMessageDetails.messageText, '手機測試')
  await b.tap('#chat-reply')
  await b.fill('#chat-text', '只打字不傳送')
  await b.tap('#chat-back')
  assert.equal(writes.length, before + 1)
  await b.tap('#songs')
  await b.tap('[data-group="stage"]')
  await b.locator('.choice').filter({ hasText: 'Princess Viral' }).tap()
  assert.equal(await b.locator('#direct-chat').count(), 0)
  assert.equal(await b.isVisible('#chat-toggle'), false)
  await b.close()

  const entry = await visit(390, 844, true)
  const beforeEntry = requests
  await entry.evaluate(() => (window.auth = 'cancel'))
  await entry.tap('#login')
  await entry.tap('.entry-google button')
  await entry.locator('.entry-google [role="status"]').filter({ hasText: '登入未完成' }).waitFor()
  await entry.fill('#nickname', 'Sora')
  // Shrink the visible area like a keyboard opening after focus.
  for (const height of [398, 280]) {
    await entry.setViewportSize({ width: 390, height })
    await entry.waitForFunction(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const field = box('#nickname')
      const clip = box('#contents')
      return document.activeElement.id === 'nickname' && field.top >= clip.top &&
        field.bottom <= Math.min(clip.bottom, innerHeight) + 1 && box('#ytstage').bottom < box('#panel').top
    })
  }
  await entry.setViewportSize({ width: 390, height: 844 })
  await entry.tap('#local-seat')
  assert.ok(await entry.isHidden('#panel'))
  assert.equal(await entry.textContent('#login'), 'Sora')
  await entry.tap('#login')
  assert.equal(await entry.locator('.entry-google').count(), 0)
  assert.equal(await entry.inputValue('#nickname'), 'Sora')
  await entry.fill('#nickname', 'Mio')
  await entry.tap('#joinform button[type="submit"]')
  assert.equal(await entry.textContent('#login'), 'Mio')
  assert.equal(requests, beforeEntry)
  await entry.close()

  const grants = await visit(1024, 768)
  const login = grants.locator('.entry-google button')
  const feedback = grants.locator('.entry-google [role="status"]')
  for (const mode of ['ok', 'defer']) {
    await grants.evaluate((auth) => (window.auth = auth), mode)
    await grants.click('#login')
    await login.click()
    await feedback.filter({ hasText: mode === 'ok' ? '已授權' : '等待 Google 授權' }).waitFor()
    await grants.click('#close')
    for (const [group, title] of [['stage', 'Princess Viral'], ['vertical', '點歌歌回']]) {
      await grants.click('#songs')
      await grants.click('[data-group="' + group + '"]')
      await grants.locator('.choice').filter({ hasText: title }).click()
    }
    // Returning to the same video must not revive a pending sign-in or a late callback.
    if (mode === 'defer')
      await grants.evaluate(() => {
        window.options.callback({ access_token: 'fixture-grant', expires_in: 3600, scope: window.options.scope })
      })
    await grants.click('#chat-toggle')
    await grants.waitForSelector('#chat-login:enabled')
    assert.equal(requests, beforeEntry)
    await grants.click('#chat-close')
  }
  // Start without a cached identity in the composer. Only the entry form loads it.
  await grants.reload({ waitUntil: 'domcontentloaded' })
  await grants.evaluate(() => {
    window.auth = 'ok'
    window.ttl = 0.3
  })
  await grants.click('#login')
  await login.click()
  await feedback.filter({ hasText: '授權已過期，請重新登入。' }).waitFor()
  assert.ok(await login.isEnabled())
  await grants.evaluate(() => (window.ttl = 3600))
  await login.click()
  await feedback.filter({ hasText: '已授權' }).waitFor()
  await grants.click('#close')
  await grants.click('#chat-toggle')
  await grants.waitForSelector('#chat-text')
  assert.equal(await grants.textContent('#chat-author'), 'Lumi · 測試頻道')
  await grants.fill('#chat-text', '前一個帳號的草稿')
  await grants.click('#chat-close')
  await grants.evaluate(() => (window.token = 'fixture-grant-2'))
  await grants.click('#login')
  await afterChatHidden(grants)
  await login.click()
  await feedback.filter({ hasText: '已授權' }).waitFor()
  await grants.click('#close')
  await grants.click('#chat-toggle')
  await grants.locator('#chat-author').filter({ hasText: 'Mio' }).waitFor()
  await grants.waitForSelector('#chat-text')
  assert.equal(await grants.inputValue('#chat-text'), '')
  await grants.click('#chat-revoke')
  await status(grants, '已解除授權')
  await grants.click('#chat-login')
  await grants.waitForSelector('#chat-text')
  await grants.close()
  assert.deepEqual(errors, [])
  console.log('Mobile direct chat and rotation passed. All Google and YouTube requests were intercepted.')
} finally {
  await browser.close()
  await server.close()
}
