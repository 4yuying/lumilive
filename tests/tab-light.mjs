import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// User-facing permission and cleanup paths use a generated canvas stream.
// Neither the real screen nor a hardware microphone is accessed.
const server = await createServer({ envDir: false, server: { host: 'localhost', port: 0, open: false } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-unsafe-swiftshader', '--mute-audio'],
})
try {
  const page = await browser.newPage({ viewport: { width: 900, height: 735 } })
  page.setDefaultTimeout(9000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route(/https:\/\/www.youtube.com\//, (r) => r.abort())
  await page.addInitScript(() => {
    if (window !== window.top) return
    window.color = '#ff0000'
    window.requestCount = 0
    window.captureMode = 'self'
    window.cropCalls = []
    Object.defineProperty(window, 'CropTarget', { value: { fromElement: async (el) => el.id } })
    Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', {
      value: async (options) => {
        window.captureOptions = options
        window.requestCount++
        if (window.captureMode === 'denied') throw new DOMException('cancelled', 'NotAllowedError')
        const canvas = document.createElement('canvas')
        canvas.width = 120
        canvas.height = 80
        const ctx = canvas.getContext('2d')
        const stream = canvas.captureStream(8)
        const track = stream.getVideoTracks()[0]
        window.captureTrack = track
        const paint = setInterval(() => {
          if (track.readyState === 'ended') return clearInterval(paint)
          ctx.fillStyle = window.color
          ctx.fillRect(0, 0, 120, 80)
        }, 80)
        track.getSettings = () => ({
          displaySurface: window.captureMode === 'monitor' ? 'monitor' : 'browser',
        })
        track.cropTo = async (target) => {
          window.cropCalls.push(target)
          if (window.captureMode === 'other') throw new DOMException('wrong tab', 'NotAllowedError')
        }
        if (window.captureMode === 'pending') await new Promise((resolve) => (window.resolvePrompt = resolve))
        return stream
      },
    })
  })
  await page.goto(
    'http://localhost:' +
      server.httpServer.address().port +
      '/#live/landscape/Gv52cL0bmTk?scene=rose&sticks=73f7ce',
    { waitUntil: 'domcontentloaded' },
  )
  await page.click('#settings')
  const button = page.locator('#tab-light')
  const getColor = () => page.locator('#spill').evaluate((el) => el.style.getPropertyValue('--side'))
  const stopped = () =>
    page.waitForFunction(
      () =>
        window.captureTrack.readyState === 'ended' &&
        !document.querySelector('#settings').classList.contains('sampling'),
    )
  const hue = (index) =>
    page.waitForFunction((i) => {
      const value = document.querySelector('#spill').style.getPropertyValue('--side')
      if (!value) return false
      const c = [1, 3, 5].map((n) => parseInt(value.slice(n, n + 2), 16))
      return c[i] >= 152 && c.every((n, j) => i === j || n < 6)
    }, index)
  assert.equal(await page.evaluate(() => window.requestCount), 0)
  const base = await getColor()
  assert.equal(base, '#a13b79')
  await button.click()
  await hue(0)
  assert.equal(await button.getAttribute('aria-pressed'), 'true')
  const options = await page.evaluate(() => window.captureOptions)
  assert.equal(options.audio, false)
  assert.equal(options.video.displaySurface, 'browser')
  assert.equal(options.surfaceSwitching, 'exclude')
  assert.deepEqual(await page.evaluate(() => window.cropCalls), ['screen'])
  await page.evaluate(() => (window.color = '#00ff00'))
  await hue(1)
  await page.evaluate(() => (window.color = '#000000'))
  await page.waitForFunction(
    (backup) => document.querySelector('#spill').style.getPropertyValue('--side') === backup,
    base,
  )
  await page.evaluate(() => (window.color = '#0000ff'))
  await hue(2)
  assert.equal(await page.evaluate(() => document.body.style.getPropertyValue('--stick')), '#73f7ce')
  await page.check('[name=mood][value=white]')
  await stopped()
  await page.check('[name=mood][value=auto]')
  for (const mode of ['denied', 'monitor', 'other']) {
    await page.evaluate((mode) => (window.captureMode = mode), mode)
    await button.click()
    await page.waitForFunction(() => document.querySelector('#mood-hint').textContent.includes('未取得畫面'))
    await stopped()
    assert.equal(await button.getAttribute('aria-pressed'), 'false')
  }
  assert.deepEqual(await page.evaluate(() => window.cropCalls), ['screen', 'screen'])
  await page.evaluate(() => (window.captureMode = 'pending'))
  await button.click()
  await page.uncheck('#ambient')
  await page.evaluate(() => window.resolvePrompt())
  await stopped()
  await page.check('#ambient')
  await page.evaluate(() => (window.captureMode = 'self'))
  await button.click()
  await hue(2)
  await page.evaluate(() => window.captureTrack.dispatchEvent(new Event('ended')))
  await stopped()
  await button.click()
  await hue(2)
  await button.click()
  await stopped()
  // Opt-in records venue presets only. The second browser never requests
  // tab permission, and a hole in the track keeps the ordinary rose cues.
  await page.evaluate(() => {
    window.seconds = 0
    window.YT = {
      PlayerState: { PLAYING: 1, PAUSED: 2, BUFFERING: 3, ENDED: 0, CUED: 5 },
      Player: class {
        constructor(id, { events }) {
          this.frame = document.getElementById(id)
          events.onReady({ target: this })
          events.onStateChange({ data: 1, target: this })
        }
        getPlayerState() {
          return 1
        }
        getIframe() {
          return this.frame
        }
        getCurrentTime() {
          return window.seconds
        }
        getDuration() {
          return 2162
        }
      },
    }
    window.onYouTubeIframeAPIReady()
    window.color = '#ff0000'
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (url) => {
          window.shared = url
        },
      },
    })
  })
  await button.click()
  await hue(0)
  assert.equal(await page.isChecked('#track-lights'), false)
  await page.check('#track-lights')
  await page.waitForFunction(() => document.querySelector('#light-length').textContent.includes('0:02'))
  await page.evaluate(() => (window.color = '#00ff00'))
  await hue(1)
  await page.evaluate(() => (window.seconds = 12))
  await page.waitForFunction(() => document.querySelector('#light-length').textContent.includes('0:04'))
  await page.click('#save-lights')
  await page.waitForSelector('#light-saved')
  // A later recording of the same entry must not reset the earlier cues.
  const savedLights = () =>
    page.evaluate(() => new URLSearchParams(location.hash.split('?')[1]).get('lights'))
  const firstPass = await savedLights()
  assert.ok(firstPass)
  await page.evaluate(() => (window.seconds = 26))
  await page.waitForFunction(() => document.querySelector('#elapsed').textContent === '0:26')
  await page.check('#track-lights')
  await page.waitForFunction(() => document.querySelector('#light-length').textContent.includes('0:02'))
  await page.click('#save-lights')
  await page.waitForSelector('#light-saved')
  assert.ok((await savedLights()).startsWith(firstPass + '-'))
  await button.click()
  await stopped()
  await page.click('#close')
  await page.click('#songs')
  await page.click('[data-action=share]')
  const link = await page.evaluate(() => window.shared)
  assert.match(link, /lights=/)
  assert.doesNotMatch(link, /token|#ff0000|#00ff00|data:image/)
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  phone.setDefaultTimeout(7000)
  await phone.route(/https:\/\/www\.youtube\.com\//, (r) => r.abort())
  await phone.addInitScript(() => {
    if (window === window.top && navigator.mediaDevices)
      Object.defineProperty(navigator.mediaDevices, 'getDisplayMedia', { value: undefined })
  })
  await phone.goto(link, { waitUntil: 'domcontentloaded' })
  const phoneColor = () => phone.locator('#spill').evaluate((e) => e.style.getPropertyValue('--side'))
  await phone.waitForFunction(() =>
    document.querySelector('#spill').style.getPropertyValue('--side').startsWith('#9'),
  )
  assert.match(await phoneColor(), /^#9/)
  await phone.evaluate(() => {
    window.seconds = 5
    window.YT = {
      PlayerState: { PLAYING: 1, PAUSED: 2, BUFFERING: 3, ENDED: 0, CUED: 5 },
      Player: class {
        constructor(id, { events }) {
          this.frame = document.getElementById(id)
          events.onReady({ target: this })
          events.onStateChange({ data: 1, target: this })
        }
        getPlayerState() {
          return 1
        }
        getIframe() {
          return this.frame
        }
        getCurrentTime() {
          return window.seconds
        }
        getDuration() {
          return 2162
        }
      },
    }
    window.onYouTubeIframeAPIReady()
  })
  await phone.waitForFunction(
    (base) => document.querySelector('#spill').style.getPropertyValue('--side') === base,
    base,
  )
  await phone.evaluate(() => (window.seconds = 12))
  await phone.waitForFunction(
    () => document.querySelector('#spill').style.getPropertyValue('--side').slice(3, 4) === '9',
  )
  assert.equal(await phone.evaluate(() => document.body.style.getPropertyValue('--stick')), '#73f7ce')
  await phone.tap('#songs')
  await phone.tap('[data-action=more]')
  await phone.tap('[data-action=edit]')
  await phone.uncheck('#keep-track')
  await phone.tap('#play-track')
  await phone.waitForFunction(
    (base) => document.querySelector('#spill').style.getPropertyValue('--side') === base,
    base,
  )
  assert.doesNotMatch(phone.url(), /lights=/)
  await phone.close()
  assert.deepEqual(errors, [])
  console.log(
    'Synthetic tab lighting, cross-device playlist lights, fixed penlights, fallback, rejected sources, permission cancellation and stream cleanup passed.',
  )
} finally {
  await browser.close()
  await server.close()
}
