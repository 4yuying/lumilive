import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { checkSpeakers, observeStage } from './speakers.mjs'
import { personalPlaylist } from './playlist.mjs'

const server = await createServer({
  envDir: false,
  define: { 'import.meta.env.VITE_GOOGLE_CLIENT_ID': '""' },
  server: { host: 'localhost', port: 0, open: false },
})
await server.listen()
const url = 'http://localhost:' + server.httpServer.address().port
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-unsafe-swiftshader', '--mute-audio'],
})
const errors = []
async function visit(width, height, isMobile = false, hash = '#qKUB-P6qfAU', tips = false) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile, hasTouch: isMobile })
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.text().includes('THREE.WebGLProgram: Shader Error')) errors.push(m.text())
  })
  // Exercise the local room independently of network conditions or ads.
  await page.route(/https:\/\/www\.youtube\.com\//, (r) => r.abort())
  // First-visit tips hold the controls in view, so other checks start as a returning viewer.
  if (!tips)
    await page.addInitScript(() => {
      try {
        localStorage.setItem('lumilive.guide', 'done')
      } catch {
        /* Blocked player frames have no storage. */
      }
    })
  await page.goto(url + hash, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#cheers .bubble')
  assert.equal(await page.locator('#venue.flat').count(), 0, 'WebGL venue is active')
  return page
}
async function mockPlayer(page, seconds) {
  // Exercise the same callbacks as the official player without depending
  // on live playback, third-party cookies or a particular stream.
  await page.evaluate((initialTime) => {
    window.YT = {
      PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0, BUFFERING: 3, CUED: 5 },
      Player: class {
        constructor(id, { events }) {
          window.mockPlayer = this
          this.dismissed = []
          this.captionsReady = () => {
            this.unloadModule = (name) => this.dismissed.push(name)
            events.onApiChange({ target: this })
          }
          this.frame = document.getElementById(id)
          this.fail = (data) => events.onError({ data, target: this })
          this.seconds = Number(new URL(this.frame.src).searchParams.get('start') ?? initialTime)
          this.seeks = []
          this.state = 2
          this.update = (state) => {
            this.state = state
            events.onStateChange({ data: this.state, target: this })
          }
          events.onReady({ target: this })
        }
        playVideo() {
          this.update(1)
        }
        pauseVideo() {
          this.update(2)
        }
        destroy() {
          this.frame.remove()
        }
        loadVideoById(song) {
          window.loaded = song.videoId
          if (window.refuseVideo === song.videoId) return this.fail(150)
          this.seconds = song.startSeconds ?? 0
          this.playVideo()
        }
        getIframe() {
          return this.frame
        }
        setSize(width, height) {
          this.frame.width = width
          this.frame.height = height
        }
        seekTo(time) {
          this.seeks.push(time)
          this.seconds = time
        }
        getPlayerState() {
          return this.state
        }
        getCurrentTime() {
          return this.seconds
        }
      },
    }
    window.onYouTubeIframeAPIReady()
  }, seconds)
}
// Run the page clock faster, so timed steps finish without long waits.
async function clockSpeed(page, speed) {
  await page.evaluate((speed) => {
    if (!window.setClockSpeed) {
      const real = performance.now.bind(performance)
      let base = real()
      let shown = base
      let rate = 1
      performance.now = () => {
        const now = real()
        shown += (now - base) * rate
        base = now
        return shown
      }
      window.setClockSpeed = (next) => {
        performance.now()
        rate = next
      }
    }
    window.setClockSpeed(speed)
  }, speed)
}
async function encore() {
  const clips = ['#live/landscape/88dUBcRyO8w?end=5', '#live/landscape/88dUBcRyO8w?t=5&end=12']
  const page = await visit(390, 844, true, clips[0] + '&list=' + encodeURIComponent(JSON.stringify(clips)))
  await mockPlayer(page, 0)
  await observeStage(page)
  await page.tap('#playback')
  const cdp = await page.context().newCDPSession(page)
  const box = await page.locator('#progress').boundingBox()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: [{ x: box.x + box.width * 0.8, y: box.y + box.height / 2 }],
  })
  assert.equal(await page.inputValue('#progress'), '4')
  await page.evaluate(() => (window.mockPlayer.seconds = 5.1))
  await page.waitForFunction(() => window.studioView.player.song.start === 5)
  assert.equal(await page.getAttribute('#progress', 'max'), '7')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [], 'release cannot seek the next excerpt')
  assert.ok(await page.isHidden('#encore'))
  await page.evaluate(() => (window.mockPlayer.seconds = 12.1))
  await page.waitForSelector('#encore')
  await validate(page, 'encore')
  assert.equal(await page.textContent('#encore strong'), 'アンコール')
  assert.equal(await page.evaluate(() => window.mockPlayer.state), 2)
  await page.tap('[data-kind=clap]')
  await page.waitForFunction(() => window.studioView.lights.heat > 0)
  await page.tap('#stop-encore')
  assert.ok(await page.isHidden('#encore'))
  const end = () => page.evaluate(() => window.mockPlayer.update(0))
  await page.tap('#playback')
  await end()
  await page.waitForSelector('#encore')
  await page.tap('#playback')
  assert.ok(await page.isHidden('#encore'))
  await page.tap('#settings')
  assert.ok(await page.isChecked('#enable-encore'))
  assert.ok(await page.isChecked('#finale'))
  await page.check('#reduce')
  await page.tap('#close')
  await end()
  await page.waitForSelector('#encore')
  await page.waitForFunction(() => window.studioView.encore && !window.studioView.lights.handClap.lengthSq())
  await clockSpeed(page, 50)
  await page.waitForSelector('#encore', { state: 'hidden' })
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'ended')
  await page.close()
}
async function penlightColors() {
  const hash = '#live/landscape/9AmTzWOnS3U?sticks='
  const a = await visit(390, 844, true, hash + 'ff79ad')
  const b = await visit(1360, 858, false, hash + 'ffc867')
  await Promise.all([observeStage(a), observeStage(b)])
  await mockPlayer(a, 0)
  await a.tap('#playback')
  await a.waitForFunction(() => {
    const { waveProgress } = window.studioView.lights
    return waveProgress.value > 0 && waveProgress.value < 1
  })
  await join(a, 'Sora', '#ffffff')
  await join(b, 'Mio', '#66dbff')
  const original = await a.evaluate(() => window.studioView.room.self)
  const remote = (color) => b.waitForFunction(({ id, seat, color }) =>
    window.studioView.room.members.some((member) =>
      member.id === id && member.seat === seat && member.color === color),
  { ...original, color })
  await remote('#ffffff')
  const colorButton = a.locator('#cheers [data-kind=wave] + #stick-color')
  assert.equal((await colorButton.textContent()).trim(), '換色')
  await colorButton.tap()
  assert.equal(await colorButton.getAttribute('aria-expanded'), 'true')
  assert.equal(await a.getAttribute('#follow', 'aria-expanded'), 'false')
  await a.waitForFunction(() => !document.querySelector('#panel').getAnimations().length)
  assert.equal(await a.locator('#rhythm').count(), 0)
  assert.equal(await a.locator('#stick-picker input').count(), 7)
  assert.equal(await a.locator('#stick-picker :checked').count(), 0, 'a personal colour is not a crowd selection')
  await a.tap('#stick-picker input[value="#ffffff"]')
  assert.deepEqual(await a.evaluate(() => window.studioView.lights.sticks.toArray()), [1, 1, 1, 1])
  await a.tap('#stick-picker input[value="#73f7ce"]')
  await remote('#73f7ce')
  await a.waitForFunction(() => window.studioView.penlight.renderedColor === '#73f7ce')
  assert.equal(await a.getAttribute('#playback', 'data-state'), 'playing')
  await colorButton.tap()

  // Slide relative to the held button without reaching for a swatch.
  const touch = await a.context().newCDPSession(a)
  async function center(page, selector) {
    const { x, y, width, height } = await page.locator(selector).boundingBox()
    return { x: x + width / 2, y: y + height / 2 }
  }
  const origin = await center(a, '#stick-color')
  async function finger(type, dx) {
    const touchPoints = dx === undefined ? [] : [{ x: origin.x + dx, y: origin.y }]
    await touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  }
  const liveColor = (page, color) => page.waitForFunction((color) => {
    const { lights, crowd, penlight } = window.studioView
    const floor = crowd.root.children[0].material.uniforms.sticks.value
    const rgb = parseInt(color.slice(1), 16)
    return document.body.style.getPropertyValue('--stick') === color &&
      penlight.renderedColor === color && lights.waveProgress.value === 1 &&
      lights.sticks.equals(floor) && floor.w === 1 &&
      floor.x === (rgb >> 16) / 255 && floor.y === ((rgb >> 8) & 255) / 255 && floor.z === (rgb & 255) / 255
  }, color)
  const blue = '#stick-picker input[value="#66dbff"]'
  const screen = await a.locator('#ytstage').boundingBox()
  for (const cancel of [true, false]) {
    await finger('touchStart', 0)
    await a.waitForSelector('#stick-color.holding')
    assert.ok(await a.isHidden('#panel'))
    await finger('touchMove', 16)
    await liveColor(a, '#ffc867')
    assert.deepEqual(await a.locator('#ytstage').boundingBox(), screen)
    await validate(a, 'held color button')
    await finger('touchMove', 0)
    await liveColor(a, '#73f7ce')
    await finger('touchMove', 44)
    await liveColor(a, '#66dbff')
    await remote('#73f7ce')
    await finger(cancel ? 'touchCancel' : 'touchEnd')
    const kept = cancel ? '#73f7ce' : '#66dbff'
    await liveColor(a, kept)
    await remote(kept)
    assert.equal(await a.locator('#stick-color.holding').count(), 0)
    assert.ok(await a.isHidden('#panel'), 'releasing the gesture must not reopen the picker')
    assert.equal(await colorButton.getAttribute('aria-expanded'), 'false')
  }
  await touch.detach()
  await colorButton.tap()
  assert.ok(await a.isChecked(blue))
  await a.evaluate(() => (window.mockPlayer.seconds = 196))
  await remote('#ff79ad')
  assert.equal(await a.locator('#stick-picker :checked').count(), 0)
  assert.equal(await a.getAttribute('#stick-picker button', 'aria-pressed'), 'true')
  assert.equal(await a.evaluate(() => document.body.style.getPropertyValue('--stick')), '#ff79ad')
  await colorButton.tap()
  assert.equal(await colorButton.getAttribute('aria-expanded'), 'false')
  assert.ok(await a.isHidden('#panel'))
  await a.tap('#follow')
  assert.equal(await a.locator('#stick-picker input').count(), 7)
  await a.tap('#close')
  await a.tap('#settings')
  assert.ok(await a.isChecked('#color-wave'))
  await a.uncheck('#color-wave')
  await a.check('#stick-picker input[value="#ffc867"]')
  await remote('#ffc867')
  await a.evaluate(() => (window.mockPlayer.seconds = 470))
  await remote('#ff79ad')
  assert.equal(await a.evaluate(() => window.studioView.lights.waveProgress.value), 1)

  // A captured mouse can also deliver a click to the trigger after pointerup.
  await b.click('#stick-color')
  await b.click(blue)
  await b.click('#stick-color')
  const button = await center(b, '#stick-color')
  await b.mouse.move(button.x, button.y)
  await b.mouse.down()
  await b.waitForSelector('#stick-color.holding')
  await b.mouse.move(button.x - 30, button.y, { steps: 5 })
  await liveColor(b, '#ffc867')
  await validate(b, 'desktop held color button')
  await b.mouse.up()
  assert.equal(await b.evaluate(() => window.studioView.palette.manual), '#ffc867')
  assert.ok(await b.isHidden('#panel'))

  // A stationary hold repeats Wave. Moving up turns that hold into a
  // color gesture, which Escape cancels even before the mouse is released.
  const wave = await center(b, '[data-kind=wave]')
  await b.mouse.move(wave.x, wave.y)
  await b.mouse.down()
  await b.waitForSelector('[data-kind=wave].holding')
  assert.ok(await b.isHidden('#panel'))
  await b.mouse.move(wave.x, wave.y - 58)
  await b.waitForSelector('#stick-color.holding')
  await liveColor(b, '#b696ff')
  await b.keyboard.press('Escape')
  await b.mouse.up()
  assert.ok(await b.isHidden('#panel'))
  assert.equal(await b.evaluate(() => window.studioView.palette.manual), '#ffc867')
  await a.close()
  await b.close()
}
async function preshowNotices() {
  const page = await visit(390, 844, true, '#DD882w-CWFI', true)
  const note = page.locator('#preshow')
  await note.waitFor()
  assert.match(await note.textContent(), /揮螢光棒/)
  for (const [width, height] of [[390, 844], [320, 568], [568, 320], [844, 390], [1360, 858]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      // The old note can fit a larger viewport before ResizeObserver has
      // positioned the player and its controls for the new orientation.
      const rect = document.querySelector('#preshow').getBoundingClientRect()
      const video = document.querySelector('#ytstage').getBoundingClientRect()
      return rect.right <= innerWidth && rect.bottom <= innerHeight &&
        Math.abs(video.left + video.right - innerWidth) <= 2
    })
    await note.waitFor()
    await validate(page, 'preshow ' + width)
  }
  await page.click('#settings')
  assert.ok(await page.isChecked('#enable-preshow'))
  await page.uncheck('#enable-preshow')
  await page.click('#close')
  assert.ok(await note.isHidden())
  await page.click('#settings')
  await page.check('#enable-preshow')
  await page.check('#reduce')
  for (const [code, label] of [['ja', '開演前の影アナ'], ['en', 'Before the show'], ['ko', '공연 전 안내'], ['zh-Hant', '開演前提醒']]) {
    await page.selectOption('#language', code)
    assert.ok((await note.textContent()).includes(label))
  }
  await page.click('#close')
  await note.waitFor()
  assert.equal(await note.evaluate((node) => node.getAnimations({ subtree: true }).length), 0)
  await clockSpeed(page, 8)
  await page.locator('#preshow span').filter({ hasText: '友善' }).waitFor()
  await page.locator('#preshow span').filter({ hasText: '虛擬演唱會場館' }).waitFor()
  await page.click('#skip-preshow')
  assert.ok(await note.isHidden())
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#cheers .bubble')
  assert.ok(await note.isHidden(), 'skip survives a reload of this tab')
  await page.close()
}
async function firstVisitTips() {
  const page = await visit(1440, 900, false, '#qKUB-P6qfAU', true)
  await mockPlayer(page, 0)
  const tip = page.locator('#guide')
  const step = (n) =>
    page.waitForFunction((n) => document.querySelector('#guide b').textContent.startsWith(n + ' '), n)
  // Tips sit beside the controls, never over the player, and let every tap through.
  const clear = () =>
    page.evaluate(() => {
      const node = document.querySelector('#guide')
      const box = node.getBoundingClientRect()
      const player = document.querySelector('#ytstage').getBoundingClientRect()
      return (
        getComputedStyle(node).pointerEvents === 'none' &&
        (box.bottom <= player.top ||
          box.top >= player.bottom ||
          box.right <= player.left ||
          box.left >= player.right)
      )
    })
  await tip.waitFor()
  assert.match(await tip.textContent(), /^1 \/ 3/)
  assert.ok(await clear(), 'the first tip leaves the player alone')
  assert.equal(await page.locator('#transport.guided').count(), 1)
  await page.waitForSelector('#preshow')
  await page.click('#playback')
  assert.ok(await page.isHidden('#preshow'))
  await step(2)
  assert.match(await tip.textContent(), /長按「換色」/)
  assert.equal(await page.locator('#cheers.guided').count(), 1)
  assert.ok(await clear(), 'the cheer tip leaves the player alone')
  // Quiet mode keeps the controls a tip explains in view.
  await page.waitForTimeout(3500)
  assert.equal(await page.locator('#venue.resting').count(), 0, 'the tip holds the controls in view')
  assert.ok(await tip.isVisible())
  // A tip hidden by an open menu keeps its time. At five times speed, four
  // seconds would use up the cheer tip if hidden time counted.
  await page.click('#settings')
  await tip.waitFor({ state: 'hidden' })
  await clockSpeed(page, 5)
  await page.waitForTimeout(4000)
  await clockSpeed(page, 1)
  await page.click('#close')
  await tip.waitFor()
  assert.match(await tip.textContent(), /^2 \/ 3/)
  await page.click('#cheers [data-kind="heart"]')
  await step(3)
  assert.equal(await page.locator('.views.guided').count(), 1)
  // Opening the camera menu ends the tips, then quiet mode resumes.
  await page.click('#view')
  await tip.waitFor({ state: 'hidden' })
  assert.equal(await page.locator('.guided').count(), 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('lumilive.guide')), 'done')
  await page.click('#close')
  await page.waitForSelector('#venue.resting')
  // The next visit starts without tips. Replaying them mid-show starts from
  // the first, which then steps aside by itself.
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#cheers .bubble')
  await page.waitForTimeout(400)
  assert.ok(await tip.isHidden(), 'tips do not return on the next visit')
  await mockPlayer(page, 0)
  await page.click('#playback')
  await page.click('#settings')
  await page.click('#replay-guide')
  await page.locator('#panel').waitFor({ state: 'hidden' })
  await tip.waitFor()
  assert.match(await tip.textContent(), /^1 \/ 3/)
  await clockSpeed(page, 5)
  await step(2)
  await page.close()
}
async function sidewaysTips() {
  // A sideways phone has no room for a tip beside the player. The tips wait
  // for a layout that fits instead of counting as seen.
  const page = await visit(844, 390, true, '#qKUB-P6qfAU', true)
  await mockPlayer(page, 0)
  await page.tap('#playback')
  // Keep the controls awake from the crowd beside the player, which can't see
  // pointer moves over its frame. At five times speed, eight seconds would use
  // up both remaining tips if a tip with no room still counted.
  await clockSpeed(page, 5)
  for (let i = 0; i < 16; i++) {
    await page.mouse.move(720 + i, 200)
    await page.waitForTimeout(500)
  }
  await clockSpeed(page, 1)
  assert.equal(await page.locator('#venue.resting').count(), 0, 'the crowd kept the controls awake')
  assert.ok(await page.locator('#guide').isHidden())
  assert.equal(await page.evaluate(() => localStorage.getItem('lumilive.guide')), null)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.mouse.move(200, 600)
  await page.locator('#guide').waitFor()
  assert.match(await page.locator('#guide').textContent(), /^2 \/ 3/)
  await page.close()
}
async function measuredTempo() {
  // Tapping a tempo in the settings retunes the effects and the hint says so.
  // This song is preset at 171 BPM, so 120 taps it down to a stream.
  const page = await visit(1440, 900)
  await page.click('#settings')
  const hint = page.locator('#effects-hint')
  assert.match(await hint.textContent(), /^每首歌自動判斷，目前為「演唱會」/)
  // Four taps exactly half a second apart, whatever the speed of this machine.
  await page.evaluate(() => {
    const real = performance.now.bind(performance)
    const start = real() - 1500
    for (let i = 0; i < 4; i++) {
      performance.now = () => start + i * 500
      document.querySelector('#tap-tempo').click()
    }
    performance.now = real
  })
  await page.waitForFunction(() =>
    document.querySelector('#effects-hint').textContent.startsWith('依實測速度判斷，目前為「歌回」'),
  )
  await page.click('#reset-tempo')
  await page.waitForFunction(() =>
    document.querySelector('#effects-hint').textContent.startsWith('每首歌自動判斷，目前為「演唱會」'),
  )
  await page.close()
}
async function beatIdle() {
  const page = await visit(390, 844, true, '')
  await mockPlayer(page, 20)
  await page.tap('#playback')
  await page.tap('#follow')
  await page.tap('#tap-tempo')
  await page.waitForSelector('#venue.resting', { timeout: 6500 })
  assert.ok(await page.isHidden('#panel'))
  await page.touchscreen.tap(8, 535)
  await page.tap('#follow')
  await page.evaluate(() => document.querySelector('#follow').classList.add('listening'))
  await page.tap('#close')
  await page.waitForSelector('#venue.resting', { timeout: 6500 })
  assert.ok(await page.isVisible('#show'))
  await page.touchscreen.tap(8, 535)
  await page.tap('#follow')
  await page.locator('#mic').focus()
  await page.keyboard.press('h')
  assert.ok(await page.isHidden('footer'))
  assert.ok(await page.isHidden('#panel'))
  await page.tap('#show')
  await page.tap('#follow')
  await page.tap('#hide')
  assert.ok(await page.isHidden('footer'))
  await page.close()
}
async function landscapePlayer() {
  const page = await visit(926, 428, true, '')
  assert.match(await page.getAttribute('meta[name="viewport"]', 'content'), /\bviewport-fit=cover\b/)
  // Mobile YouTube loads its safe-area padding separately from the video.
  // The controls stay fixed to the viewport even when the picture moves.
  let loads = 0
  await page.route('https://www.youtube.com/embed/**', (route) => {
    loads++
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><style>
        html { overflow: hidden }
        body { position: absolute; margin: 0; overflow: hidden }
        body, #player, #picture { width: 100%; height: 100% }
        #controls { position: fixed; inset: 0; display: grid; place-items: center }
      </style><div id="player"><div id="picture"></div></div><div id="controls"><button>Play</button></div>`,
    })
  })
  await page.reload()
  const frame = await (await page.locator('#ytstage').elementHandle()).contentFrame()
  const video = frame.locator('#picture')
  const padding = (size) => frame.evaluate((px) => {
    document.body.style.padding = '0 ' + px + 'px 21px'
    return ['#picture', '#controls'].map((selector) => document.querySelector(selector).getBoundingClientRect().left)
  }, size)
  const setInset = (size) => page.evaluate((value) => {
    const style = document.documentElement.style
    style.setProperty('--safe-left', value + 'px')
    style.setProperty('--safe-right', value + 'px')
    style.setProperty('--safe-bottom', '21px')
  }, size)
  await setInset(47)
  const history = await page.evaluate(() => window.history.length)
  await mockPlayer(page, 30)
  await page.tap('#playback')
  async function checkVideo() {
    await frame.waitForFunction(
      () => document.querySelector('#picture').getBoundingClientRect().left === 0,
      undefined,
      { timeout: 4000 },
    )
    const screen = await page.locator('#ytstage').boundingBox()
    assert.deepEqual(await video.boundingBox(), screen)
    assert.deepEqual(await frame.locator('#controls').boundingBox(), screen)
    assert.equal(await page.locator('#ytstage').evaluate((el) => el.style.width), '')
  }
  // Let the first alignment finish *before* the mobile styles arrive.
  // Neither the top-level safe area nor the iframe dimensions change here.
  await page.waitForTimeout(750)
  assert.deepEqual(await padding(47), [47, 0])
  await checkVideo()
  await page.tap('#playback')
  await frame.evaluate(() => window.scrollTo(0, 0))
  await checkVideo()
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'paused')
  await page.tap('#playback')
  async function check(width, height, inset) {
    await padding(inset)
    await setInset(inset)
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const box = document.querySelector('#ytstage').getBoundingClientRect()
      return Math.abs(box.left + box.right - innerWidth) <= 1
    })
    await checkVideo()
    assert.deepEqual(await page.locator('#venue').boundingBox(), { x: 0, y: 0, width, height })
    await validate(page, 'embedded video ' + width + 'x' + height)
  }
  await check(926, 428, 47)
  await check(428, 926, 0)
  await check(926, 428, 47)
  await check(926, 428, 59)
  await check(667, 375, 44)
  const full = await video.boundingBox()
  await page.tap('#settings')
  await page.waitForSelector('#panel.tool-menu')
  assert.ok((await video.boundingBox()).width < full.width - 44)
  await checkVideo()
  await page.tap('#close')
  await page.waitForSelector('#panel', { state: 'hidden' })
  await checkVideo()
  assert.deepEqual(await video.boundingBox(), full)
  assert.equal(loads, 1)
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [])
  assert.equal(await page.evaluate(() => window.history.length), history)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  await page.close()
}
async function mobileStage() {
  // A docked menu shifts the player left. Looking across the stage from
  // the left seat then exposes the most distant part of the right wing.
  const page = await visit(932, 320, true, '#live/landscape/abcdef12345')
  await observeStage(page)
  await page.evaluate(() => {
    const style = document.documentElement.style
    style.setProperty('--safe-left', '47px')
    style.setProperty('--safe-right', '47px')
    window.studioView.reduced = true
    window.studioView.view = 3
  })
  await page.tap('#settings')
  await page.waitForFunction(() => window.studioView.videoLeft < 200 && window.studioView.screenTilt > 0)
  const spill = await page.locator('#spill').evaluate((el) => getComputedStyle(el, '::before').maskImage)
  assert.notEqual(spill, 'none', 'wide mobile studio lights follow the player')
  const edges = await page.evaluate(() => {
    const { stage, camera } = window.studioView
    return ['studio-backdrop', 'stage-apron'].map((name) => {
      const mesh = stage.root.getObjectByName(name)
      const { attributes, parameters } = mesh.geometry
      return [0, parameters.widthSegments].map((i) =>
        camera.position.clone().fromBufferAttribute(attributes.position, i).applyMatrix4(mesh.matrixWorld).project(camera).x,
      )
    })
  })
  for (const [left, right] of edges) assert.ok(left < -1 && right > 1, 'full-width wall and apron')
  await page.close()

  const vertical = await visit(926, 428, true, '#live/portrait/abcdef12345?scene=blue')
  await observeStage(vertical)
  const wings = await vertical.evaluate(() => {
    const { stage, screenHalfWidth } = window.studioView
    const panels = stage.root.getObjectByName('portrait-wings')
    const apron = stage.root.getObjectByName('stage-apron')
    if (!apron.material.uniforms.softenFloor.value || !panels.visible || panels.children.length !== 2) return false
    return panels.children.every((panel) => {
      const centre = Math.abs(panel.position.x), span = Math.abs(panel.scale.x) / 2
      return centre - span <= screenHalfWidth && centre + span >= 8
    })
  })
  assert.ok(wings, 'portrait concerts fill both sides of the wide backing and soften the floor')
  await validate(vertical, 'vertical concert on a landscape phone')
  await vertical.close()
}
async function mobileSeek() {
  // Cross 10:00 on a narrow phone. The longer elapsed label shrinks the track.
  const page = await visit(390, 844, true, '#E_DAFCbFGzs')
  await mockPlayer(page, 0)
  await page.tap('#playback')
  const cdp = await page.context().newCDPSession(page)
  const slider = page.locator('#progress:enabled')
  for (const [width, height] of [[390, 844], [926, 428]]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    const box = await slider.boundingBox()
    const max = Number(await slider.getAttribute('max'))
    const touch = (type, fraction, dy = 0) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: fraction === undefined ? [] :
        [{ x: box.x + box.width * fraction, y: box.y + box.height / 2 + dy }],
    })
    const seeks = () => page.evaluate(() => window.mockPlayer.seeks.length)
    const before = await seeks()
    await touch('touchStart', 0.2)
    await touch('touchMove', 0.75, -32)
    await page.waitForTimeout(width === 390 ? 3100 : 250)
    assert.ok(await page.isHidden('#show'), 'holding a preview keeps the transport visible')
    const preview = Number(await slider.inputValue())
    assert.ok(Math.abs(preview - max * 0.75) <= 2)
    assert.equal(await seeks(), before)
    await touch('touchEnd')
    await page.waitForTimeout(100)
    assert.equal(await seeks(), before + 1)
    assert.equal(await page.evaluate(() => window.mockPlayer.seeks.at(-1)), preview)
    await touch('touchStart', 0.1)
    await touch('touchCancel')
    assert.equal(Number(await slider.inputValue()), preview)
    await touch('touchStart', 0.3)
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await touch('touchEnd')
    assert.equal(Number(await slider.inputValue()), preview)
    assert.equal(await seeks(), before + 1)
  }
  assert.equal(await page.locator('#title').evaluate((el) =>
    el.dispatchEvent(new Event('contextmenu', { bubbles: true, cancelable: true }))), false)
  await page.close()
}
async function penlightSwing() {
  const page = await visit(926, 428, true, '#88dUBcRyO8w')
  await observeStage(page)
  const { samples, sweeps, wings } = await page.evaluate(() => {
    const { renderer, camera, crowd, canvas } = window.studioView
    renderer.setAnimationLoop(null)
    // Read the WebGL pixels behind the iframe. Exclude the wider soft halos.
    const [body, arm, other] = crowd.root.children
    for (const mesh of crowd.root.children) mesh.visible = !mesh.material.defines.BLOOM
    const { index, attributes, drawRange } = arm.geometry
    const grip = drawRange.count
    const tube = (i) => attributes.part.getX(i) === 4
    const start = index.array.findIndex(tube)
    const count = index.array.filter(tube).length
    renderer.setClearColor(0)
    const gl = renderer.getContext()
    const screen = document.querySelector('#ytstage').getBoundingClientRect()
    const box = canvas.getBoundingClientRect()
    const x = Math.round((screen.left - box.left) * canvas.width / box.width)
    const width = Math.round(screen.width * canvas.width / box.width)
    const bottom = Math.round((box.bottom - screen.bottom) * canvas.height / box.height)
    const pixels = new Uint8Array(width * canvas.height * 4)
    const uniforms = arm.material.uniforms
    uniforms.calm.value = 1
    const samples = Array.from({ length: 8 }, (_, step) => {
      uniforms.beat.value = step / 4
      // First measure both sticks alone, even if another fan hides a tip.
      body.visible = false
      for (const mesh of [arm, other]) mesh.geometry.setDrawRange(start, count)
      renderer.render(crowd.root, camera)
      gl.readPixels(x, 0, width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let columns = 0, gap = 0, highest = -1
      for (let col = 0; col < width; col++) {
        for (let y = canvas.height - 1; y >= 0; y--) {
          if (!pixels[(y * width + col) * 4 + 2]) continue
          highest = Math.max(highest, y)
          gap += bottom - y
          columns++
          break
        }
      }
      // Restore heads and arms to measure the lights actually visible
      // between them in the lower seating area, away from the stage rim.
      body.visible = true
      for (const mesh of [arm, other]) mesh.geometry.setDrawRange(0, grip)
      renderer.render(crowd.root, camera)
      const height = Math.floor(bottom * 0.4)
      gl.readPixels(x, Math.floor(bottom * 0.18), width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      let lit = 0
      for (let i = 0; i < width * height * 4; i += 4) {
        if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 145) lit++
      }
      return { clear: highest < bottom, visible: columns > width / 2, gap: gap / columns, lit: lit / (width * height) }
    })
    // Isolate the nearest right-hand stick in each of the first two
    // rows. A sideways correction used to reverse their swing on camera.
    const { seat, traits } = attributes
    const near = Array.from({ length: arm.geometry.instanceCount }, (_, i) => i).filter((i) =>
      seat.getZ(i) > camera.position.z - 1.2 && traits.getZ(i) > 0 &&
      seat.getX(i) > camera.position.x && seat.getX(i) < camera.position.x + 0.8,
    )
    // Sample both hands of a two-stick fan on each side. Their different
    // seat angles used to turn the same beat into opposing movements.
    const paired = Array.from({ length: other.geometry.instanceCount }, (_, i) => i)
    const sides = [[-1.2, 1], [1.9, 2.1]].map(([across, depth]) => paired.find((i) =>
      Math.abs(seat.getX(i) - camera.position.x - across) < 0.15 &&
      Math.abs(camera.position.z - seat.getZ(i) - depth) < 0.15,
    ))
    body.visible = false
    for (const mesh of [arm, other]) {
      mesh.geometry.instanceCount = 1
      mesh.geometry.setDrawRange(start, count)
    }
    const row = new Uint8Array(canvas.width * canvas.height * 4)
    function track(mesh, i) {
      if (i === undefined) throw new Error('Missing two-stick spectator')
      arm.visible = mesh === arm
      other.visible = mesh === other
      const { array, stride } = seat.data
      array.copyWithin(0, i * stride, (i + 1) * stride)
      seat.data.needsUpdate = true
      return samples.map((_, step) => {
        uniforms.beat.value = step / 4
        renderer.render(crowd.root, camera)
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, row)
        for (let j = row.length - 2; j >= 0; j -= 4) {
          if (row[j]) return ((Math.floor(j / 4) % canvas.width) - x) / width
        }
      })
    }
    const sweeps = near.map((i) => track(arm, i))
    uniforms.calm.value = 0
    const wings = sides.flatMap((i) => [track(arm, i), track(other, i)])
    return { samples, sweeps, wings }
  })
  await page.close()
  assert.ok(samples.every((s) => s.visible && s.clear), 'the tubes stay visible below the player throughout the swing')
  assert.ok(samples.every((s) => s.lit > 0.18), 'the middle and back stay filled with lights throughout the swing')
  const [left, , across, , right, , back] = samples.map((s) => s.gap)
  assert.ok(Math.max(across, back) < Math.min(left, right), 'both sweeps crest between the turnarounds')
  assert.equal(sweeps.length, 2)
  for (const xs of sweeps) {
    assert.ok(xs[2] > 0.7 && xs[2] < 1, 'the right-hand sticks pass under the lower right corner')
  }
  for (const xs of [...sweeps, ...wings]) {
    for (let i = 0; i < xs.length; i++) {
      const next = xs[(i + 1) % xs.length]
      assert.ok(i < 4 ? next > xs[i] : next < xs[i], 'each stick changes direction only on the beat')
    }
  }
}
async function quietPhone() {
  const page = await visit(390, 844, true, '')
  assert.match(await page.getAttribute('#ytstage', 'src'), /embed\/88dUBcRyO8w/)
  await page.tap('#login')
  assert.equal(await page.locator('.swatches input').count(), 7)
  assert.equal(await page.getAttribute('.swatches input:checked', 'aria-label'), '藍紫')
  await page.tap('#close')
  await page.tap('#settings')
  assert.ok(await page.isChecked('#quiet'))
  assert.ok(await page.isChecked('#simple-controls'))
  assert.ok(await page.isChecked('#autonext'))
  assert.match(await page.getAttribute('#ytstage', 'src'), /controls=0.*disablekb=1.*fs=0/)
  await page.tap('#close')
  await mockPlayer(page, 20)
  assert.equal(await page.getAttribute('#playback', 'aria-label'), '播放')
  await page.tap('#playback')
  assert.equal(await page.getAttribute('#playback', 'aria-label'), '暫停')
  await page.evaluate(() => window.mockPlayer.captionsReady())
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.dismissed), ['captions'])
  const frame = await page.locator('#ytstage').elementHandle()
  const before = await frame.boundingBox()
  await page.waitForSelector('#venue.resting')
  await page.locator('header').waitFor({ state: 'hidden' })
  assert.deepEqual(await frame.boundingBox(), before, 'quiet mode keeps the stage fixed')
  await page.touchscreen.tap(8, 535)
  await page.waitForSelector('header:visible')
  assert.equal(await page.isVisible('#show'), false)
  await checkCrowdSignals(page, true)
  await page.waitForSelector('#penlight:visible')
  for (const [width, height] of [[926, 428], [832, 428], [832, 407], [844, 390]]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const box = document.querySelector('#ytstage').getBoundingClientRect()
      return box.width >= 356 && Math.abs(box.left + box.right - innerWidth) <= 1
    })
    assert.ok(await frame.evaluate((el) => el.isConnected))
    await validate(page, 'landscape phone after waking ' + width + 'x' + height)
  }
  for (const height of [350, 304, 290, 390]) {
    await page.setViewportSize({ width: 844, height })
    await page.evaluate(() => {
      for (const edge of ['left', 'right', 'bottom'])
        document.documentElement.style.setProperty('--safe-' + edge, edge === 'bottom' ? '21px' : '52px')
    })
    await page.waitForFunction(() => document.querySelector('#venue').clientHeight === innerHeight)
    await page.mouse.move(10, height / 2)
    await validate(page, 'landscape safe area ' + height)
    assert.ok(await frame.evaluate((el) =>
      el.isConnected && +el.width === el.clientWidth && +el.height === el.clientHeight,
    ), 'YouTube receives the new stage dimensions without a reload')
  }
  await page.evaluate(() => {
    for (const edge of ['left', 'right', 'bottom']) document.documentElement.style.removeProperty('--safe-' + edge)
  })
  await page.waitForSelector('#venue.resting')
  await page.keyboard.press('k')
  await page.waitForSelector('footer:visible')
  assert.ok(await page.isHidden('#show'))
  await page.setViewportSize({ width: 360, height: 640 })
  await page.waitForFunction(() => {
    const box = document.querySelector('#ytstage').getBoundingClientRect()
    return Math.abs(box.left + box.right - innerWidth) <= 1
  })
  assert.ok((await frame.boundingBox()).width >= 356, 'avoid letterboxing on 360px phones')
  await validate(page, 'narrow phone after pausing')
  await page.tap('#settings')
  await page.tap('#simple-controls')
  await page.tap('#close')
  assert.equal(await page.locator('#ytstage').count(), 1)
  assert.ok(!(await frame.evaluate((el) => el.isConnected)))
  assert.match(await page.getAttribute('#ytstage', 'src'), /controls=1.*disablekb=0.*fs=1.*start=20/)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'paused')
  await page.tap('#playback')
  await page.evaluate(() => window.mockPlayer.captionsReady())
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.dismissed), [])
  await page.tap('#settings')
  await page.tap('#simple-controls')
  await page.tap('#close')
  assert.match(await page.getAttribute('#ytstage', 'src'), /controls=0.*disablekb=1.*start=20/)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  await observeStage(page)
  await page.evaluate(() => (window.mockPlayer.seconds = 247))
  await page.waitForFunction(() => window.studioView.lights.applause > 0.9)
  await page.evaluate(() => window.mockPlayer.update(window.YT.PlayerState.ENDED))
  await page.waitForSelector('#venue.finale')
  assert.ok(await page.evaluate(() => window.studioView.lights.confettiAge < 2 && !window.loaded))
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#arena')).opacity) < 0.4)
  assert.equal(await page.locator('#screen').evaluate((node) => getComputedStyle(node).opacity), '1')
  await page.waitForFunction(() => window.loaded === 'E_DAFCbFGzs')
  assert.equal(await page.evaluate(() => window.studioView.lights.applause), 0)
  assert.equal(await page.textContent('#title'), 'IRIS OUT')
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  await page.evaluate(() => window.mockPlayer.pauseVideo())
  await page.tap('#settings')
  await page.uncheck('#autonext')
  await page.tap('#close')
  await page.tap('#playback')
  await page.evaluate(() => window.mockPlayer.update(window.YT.PlayerState.ENDED))
  assert.equal(await page.getAttribute('#playback', 'aria-label'), '重新播放')
  await page.tap('#playback')
  assert.equal(await page.evaluate(() => window.loaded), 'E_DAFCbFGzs')
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  await page.tap('#playback')
  await page.tap('#follow')
  assert.equal(await page.getAttribute('#follow', 'aria-expanded'), 'true')
  assert.equal(await page.isChecked('#mic'), false)
  const beatPanel = await page.locator('#panel.dock-menu').boundingBox()
  const dock = await page.locator('.views').boundingBox()
  assert.ok(beatPanel.y + beatPanel.height < dock.y, 'beat controls open above their shared dock')
  await page.tap('#close')
  assert.equal(await page.getAttribute('#follow', 'aria-expanded'), 'false')
  await page.close()
}
async function assertConcertSource(page, start = 0) {
  const source = new URL(await page.getAttribute('#ytstage', 'src'))
  assert.equal(source.pathname, '/embed/E_DAFCbFGzs')
  assert.equal(Number(source.searchParams.get('start')), start)
  assert.ok(!source.searchParams.has('end'), 'the concert keeps playing after IRIS OUT')
}
async function recordingStartRecovery() {
  const viral = await visit(390, 844, true, '#88dUBcRyO8w')
  await mockPlayer(viral, 0)
  await viral.tap('#playback')
  await viral.evaluate(() => {
    const slider = document.querySelector('#progress')
    slider.value = '100'
    slider.dispatchEvent(new Event('input'))
    slider.dispatchEvent(new Event('change'))
    const old = window.mockPlayer
    old.update(window.YT.PlayerState.BUFFERING)
    old.fail(5)
    old.fail(5)
  })
  assert.equal(await viral.getAttribute('#playback', 'data-state'), 'playing')
  assert.equal(await viral.evaluate(() => window.mockPlayer.seconds), 0)
  assert.match(await viral.getAttribute('#artist', 'href'), /88dUBcRyO8w&t=100s$/)
  await viral.evaluate(() => window.mockPlayer.fail(5))
  assert.equal(await viral.getAttribute('#playback', 'data-state'), 'error')
  await viral.close()

  for (const [id, start] of [['qKUB-P6qfAU', 358], ['tIBG9ymUNFU', 3908], ['N6iEdW5cpzk', 5992]]) {
    const page = await visit(844, 390, true, '#' + id)
    await mockPlayer(page, 0)
    const bookmark = page.url()
    assert.equal(await page.evaluate(() => window.mockPlayer.seconds), start)
    // Only the initial seek fails. Retain the player activated by the tap.
    const frame = await page.locator('#ytstage').elementHandle()
    await page.evaluate(() => {
      const load = window.mockPlayer.loadVideoById
      window.mockPlayer.loadVideoById = function (song) {
        window.retry = song
        load.call(this, song)
      }
      window.mockPlayer.playVideo = function () {
        delete this.playVideo
        this.update(window.YT.PlayerState.BUFFERING)
        this.fail(5)
      }
    })
    await page.tap('#playback')
    await page.waitForSelector('#playback[data-state="playing"]')
    await page.waitForSelector('#player-note')
    await validate(page, 'landscape retry notice ' + id)
    assert.ok(await frame.evaluate((el) => el.isConnected))
    const retry = await page.evaluate(() => window.retry)
    assert.equal(retry.videoId, id)
    assert.equal(retry.startSeconds ?? 0, 0)
    assert.equal(retry.endSeconds, undefined)
    assert.equal(await page.evaluate(() => window.mockPlayer.seconds), 0)
    assert.equal(page.url(), bookmark)
    assert.ok(await page.isHidden('#playback-error'))
    await page.close()
  }

  // A failed cue must not start playback before the viewer presses play.
  const idle = await visit(1024, 768, false, '#tIBG9ymUNFU')
  await mockPlayer(idle, 0)
  await idle.evaluate(() => window.mockPlayer.fail(5))
  assert.equal(await idle.getAttribute('#playback', 'data-state'), 'error')
  assert.equal(await idle.evaluate(() => window.mockPlayer.seconds), 3908)
  await idle.close()

  // Buffering after successful playback is not an initial seek failure.
  const played = await visit(844, 390, true, '#qKUB-P6qfAU')
  await mockPlayer(played, 0)
  await played.tap('#playback')
  await played.evaluate(() => {
    window.mockPlayer.update(window.YT.PlayerState.BUFFERING)
    window.mockPlayer.fail(5)
  })
  assert.ok(await played.isVisible('#from-start'))
  assert.equal(await played.evaluate(() => window.mockPlayer.seconds), 358)
  await played.close()

  // Continuous playback should try the same recording before skipping it.
  const page = await visit(844, 390, true, '#2nFCvxTjr-Q')
  await mockPlayer(page, 0)
  await page.tap('#playback')
  await page.evaluate(() => {
    window.YT.Player.prototype.playVideo = function () {
      this.update(window.YT.PlayerState.BUFFERING)
    }
    window.mockPlayer.update(window.YT.PlayerState.ENDED)
  })
  await page.waitForFunction(() => window.loaded === 'qKUB-P6qfAU')
  assert.equal(await page.evaluate(() => window.mockPlayer.seconds), 358)
  await page.evaluate(() => {
    window.loaded = null
    window.mockPlayer.fail(5)
  })
  assert.equal(await page.evaluate(() => window.loaded), 'qKUB-P6qfAU')
  assert.equal(await page.evaluate(() => window.mockPlayer.seconds), 0)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'buffering')
  const retry = await page.locator('#ytstage').elementHandle()
  await page.evaluate(() => window.mockPlayer.fail(5))
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'error')
  assert.ok(await retry.evaluate((frame) => frame.isConnected), 'a second failure must not loop')
  await page.waitForFunction(() => window.loaded === 'DD882w-CWFI')
  // A second failure while explicitly retrying cancels the pending skip.
  await page.evaluate(() => {
    window.mockPlayer.fail(150)
    window.YT.Player.prototype.playVideo = function () { this.fail(150) }
    document.querySelector('#playback').click()
  })
  await page.waitForTimeout(1100)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'error')
  assert.equal(await page.evaluate(() => window.loaded), 'DD882w-CWFI')
  assert.match(page.url(), /#DD882w-CWFI/)
  await page.close()
}
async function concertChapters() {
  const page = await visit(1024, 768, false, '#E_DAFCbFGzs')
  await assertConcertSource(page)
  await mockPlayer(page, 0)
  const frame = await page.locator('#ytstage').elementHandle()
  const side = () => page.locator('#spill').evaluate((el) => el.style.getPropertyValue('--side'))
  const expectTitle = (name) =>
    page.waitForFunction((title) => document.querySelector('#title').textContent === title, name)
  // Normal playback crosses chapter boundaries without a player state event.
  async function at(seconds, title) {
    await page.evaluate((time) => (window.mockPlayer.seconds = time), seconds)
    await expectTitle(title)
  }
  await page.click('#playback')
  await at(0, 'IRIS OUT')
  await at(152, 'ののの音々ネ！')
  await at(362, 'MC')
  await at(411, 'ロクデナシテンシ')
  await at(590, 'HYPE SEEKER')
  await at(769, 'Princess Viral')

  // Pause to bring back the controls even if quiet mode hid them. A seek
  // while paused changes the picture, but buffering holds the last frame.
  await page.evaluate(() => window.mockPlayer.pauseVideo())
  await at(12, 'IRIS OUT')
  const intro = await side()
  assert.ok(intro)
  await page.evaluate(async () => {
    window.mockPlayer.update(window.YT.PlayerState.BUFFERING)
    window.mockPlayer.seconds = 590
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  assert.equal(await page.textContent('#title'), 'IRIS OUT')
  assert.equal(await side(), intro)
  await page.evaluate(() => window.mockPlayer.pauseVideo())
  await expectTitle('HYPE SEEKER')
  await at(51, 'IRIS OUT')
  assert.notEqual(await side(), intro, 'the stage picks up the new lighting within the same song')
  await at(590, 'HYPE SEEKER')
  await page.click('#songs')
  const weekend = page.locator('.chapters[data-video="E_DAFCbFGzs"]')
  assert.equal(await weekend.locator('[data-chapter="590"]').getAttribute('aria-current'), 'true')
  await weekend.locator('[data-chapter="411"]').click()
  await expectTitle('ロクデナシテンシ')
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [411])
  await page.click('#playback')
  await page.click('#rewind')
  await expectTitle('MC')
  await page.click('#forward')
  await expectTitle('ロクデナシテンシ')
  await page.waitForFunction(() => document.querySelector('#duration').textContent === '16:58')
  await page.locator('#progress').evaluate((input) => {
    input.value = '612'
    input.dispatchEvent(new Event('input'))
    input.value = '800'
    input.dispatchEvent(new Event('input'))
  })
  assert.equal(await page.textContent('#elapsed'), '13:20')
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [411, 401, 411])
  await page.locator('#progress').dispatchEvent('change')
  await expectTitle('Princess Viral')
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'paused')
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [411, 401, 411, 800])
  assert.ok(
    await frame.evaluate((el) => el === document.querySelector('#ytstage')),
    'seeking reuses the player',
  )
  await page.keyboard.press('j')
  await page.keyboard.press('l')
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks.slice(-2)), [790, 800])
  // A delayed iframe may keep returning its last clock value after a seek.
  await page.evaluate(() => {
    window.mockPlayer.seekTo = () => {}
  })
  await page.click('#songs')
  await weekend.locator('[data-chapter="590"]').click()
  await page.waitForTimeout(300)
  assert.equal(await page.textContent('#title'), 'HYPE SEEKER')
  await page.evaluate(() => window.mockPlayer.fail(5))
  assert.equal(await page.getAttribute('#playback', 'aria-label'), '重試播放')
  assert.equal(await page.innerText('#playback-error'), '播放中斷')
  assert.ok(await page.isHidden('#progress'))
  assert.ok(await page.isVisible('#skip-video'))
  assert.ok(await page.isVisible('#from-start'))
  assert.match(await page.getAttribute('#artist', 'href'), /t=590s/)
  await page.click('#playback')
  await assertConcertSource(page, 590)
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  assert.ok(await page.isHidden('#from-start'))
  await page.evaluate(() => window.mockPlayer.fail(5))
  const bookmark = page.url()
  await page.click('#from-start')
  assert.equal(page.url(), bookmark)
  assert.equal(await page.textContent('#title'), 'IRIS OUT')
  assert.ok(!new URL(await page.getAttribute('#ytstage', 'src')).searchParams.has('start'))
  await page.evaluate(() => window.mockPlayer.fail(150))
  assert.ok(await page.isHidden('#from-start'))
  assert.equal(await page.innerText('#playback-error'), '嵌入受限')
  assert.match(await page.getAttribute('#artist', 'href'), /youtube\.com\/watch\?v=E_DAFCbFGzs/)
  await page.click('#settings')
  await page.uncheck('#autonext')
  await page.click('#close')
  await page.click('#skip-video')
  assert.equal(await page.evaluate(() => window.loaded), '9AmTzWOnS3U')
  assert.ok(await page.isHidden('#skip-video'))
  assert.ok(await page.isHidden('#playback-error'))
  assert.ok(await page.isVisible('#progress'))
  await page.close()
}
async function weekendTenChapters() {
  const page = await visit(390, 844, true, '#9AmTzWOnS3U')
  const source = new URL(await page.getAttribute('#ytstage', 'src'))
  assert.equal(source.pathname, '/embed/9AmTzWOnS3U')
  assert.ok(!source.searchParams.has('end'))
  await mockPlayer(page, 0)
  assert.equal(await page.textContent('#duration'), '18:15')
  assert.equal(await page.textContent('#title'), '絶対零度')
  await validate(page, 'Weekend 10 portrait phone')
  const frame = await page.locator('#ytstage').elementHandle()
  const list = page.locator('.chapters[data-video="9AmTzWOnS3U"]')
  await page.tap('#songs')
  assert.equal(await page.getAttribute('[data-group=stage]', 'aria-pressed'), 'true')
  assert.deepEqual(await page.locator('.choice strong').allTextContents(), [
    'Princess Viral',
    'YouTube Music Weekend 12.0',
    'YouTube Music Weekend 10.0',
    '音ノ乃のの 3Dお披露目会',
    'ののの音々ネ！',
  ])
  assert.equal(await list.locator('[data-chapter]').count(), 5)
  assert.equal(await list.locator('[aria-current=true]').getAttribute('data-chapter'), '0')
  const palette = new Set()
  for (const [seconds, title] of [
    [0, '絶対零度'],
    [195, 'アルテマ'],
    [469, 'あいつら全員同窓会'],
    [725, 'ロクデナシテンシ'],
    [904, 'HYPE SEEKER'],
  ]) {
    await list.locator('[data-chapter="' + seconds + '"]').tap()
    assert.equal(await page.evaluate(() => window.mockPlayer.seconds), seconds)
    assert.equal(await page.textContent('#title'), title)
    await page.evaluate(() => window.mockPlayer.pauseVideo())
    await page.waitForFunction(
      (previous) => {
        const spill = document.querySelector('#spill').style.getPropertyValue('--side')
        return spill && !previous.includes(spill)
      },
      [...palette],
    )
    palette.add(await page.locator('#spill').evaluate((el) => el.style.getPropertyValue('--side')))
    await page.tap('#songs')
    assert.equal(await list.locator('[aria-current=true]').getAttribute('data-chapter'), String(seconds))
  }
  await page.tap('#close')
  await page.setViewportSize({ width: 844, height: 390 })
  // The viewport changes before ResizeObserver projects the stage.
  await page.waitForFunction(() => {
    const box = document.querySelector('#ytstage').getBoundingClientRect()
    return innerWidth === 844 && Math.abs(box.left + box.right - innerWidth) <= 1
  })
  await validate(page, 'Weekend 10 landscape phone')
  assert.ok(await frame.evaluate((el) => el.isConnected))
  await page.tap('#songs')
  await page.tap('[data-group=other]')
  await page.tap('#use-current')
  assert.equal(await page.inputValue('#stream-section'), '904')
  await page.selectOption('#stream-section', '195')
  await page.fill('#stream-title', 'アルテマ LIVE')
  await page.tap('#play-track')
  assert.match(page.url(), /#live\/landscape\/9AmTzWOnS3U\?t=195&end=469/)
  assert.equal(await page.getAttribute('#progress', 'max'), '274')
  assert.equal(await page.textContent('#title'), 'アルテマ LIVE')
  const bookmark = page.url()
  await page.evaluate(() => window.mockPlayer.fail(5))
  assert.ok(await page.isHidden('#skip-video'), 'a one-video queue cannot skip to a different video')
  assert.match(await page.textContent('#artist'), /YouTube 3:15/)
  assert.match(await page.getAttribute('#artist', 'href'), /9AmTzWOnS3U&t=195s$/)
  await validate(page, 'Weekend 10 recovery controls')
  await page.tap('#from-start')
  assert.equal(page.url(), bookmark)
  assert.equal(await page.textContent('#title'), '絶対零度')
  assert.equal(await page.textContent('#duration'), '18:15')
  await page.tap('#songs')
  assert.match(await page.locator('.queue-item.selected small').textContent(), /3:15–7:49/)
  assert.equal(await page.locator('.queue-item.selected strong').textContent(), 'アルテマ LIVE')
  await page.tap('[data-action=more]')
  await page.tap('[data-action=edit]')
  await page.check('[name=sticks][value="#73f7ce"]')
  await page.tap('#play-track')
  await page.tap('#close')
  assert.equal(await page.textContent('#title'), '絶対零度')
  assert.equal(await page.textContent('#duration'), '18:15')
  assert.match(page.url(), /t=195&end=469&sticks=73f7ce/)
  await page.evaluate(() => (window.mockPlayer.seconds = 196))
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'アルテマ LIVE')
  await page.evaluate(() => (window.mockPlayer.seconds = 470))
  await page.waitForFunction(() => document.querySelector('#title').textContent === 'あいつら全員同窓会')
  await page.close()
}
async function toolMenus() {
  for (const hash of ['', '#DD882w-CWFI']) {
    const page = await visit(1360, 858, true, hash)
    const frame = await page.locator('#ytstage').elementHandle()
    const before = await frame.boundingBox()
    const check = () => page.waitForFunction(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const menu = box('#panel')
      const video = box('#ytstage')
      const footer = box('footer')
      const contents = document.querySelector('#contents')
      return (
        !document.querySelector('#venue').inert &&
        document.querySelector('#venue').clientWidth === innerWidth &&
        menu.top >= box('header').bottom &&
        menu.left >= 0 && menu.right <= innerWidth && menu.bottom <= innerHeight &&
        (!footer.height || menu.bottom < footer.top) &&
        contents.clientHeight > 0 && contents.scrollWidth <= contents.clientWidth + 1 &&
        video.width >= 200 && video.height >= 200 &&
        (video.right < menu.left || video.bottom < menu.top)
      )
    })
    await page.tap('#settings')
    await check()
    await page.locator('#replay-guide').scrollIntoViewIfNeeded()
    assert.ok(await page.locator('#contents').evaluate((node) => node.scrollTop > 0))
    for (const [width, height] of [[390, 844], [844, 390], [480, 320], [320, 568], [1360, 858]]) {
      await page.setViewportSize({ width, height })
      await check()
      await page.tap('#login')
      await check()
      assert.equal(await page.locator('#contents').evaluate((node) => node.scrollTop), 0)
      assert.equal(await page.getAttribute('#settings', 'aria-expanded'), 'false')
      await page.tap('#settings')
      await check()
    }
    await page.tap('#login')
    await page.locator('#nickname').pressSequentially('Hi')
    assert.equal(await page.inputValue('#nickname'), 'Hi')
    await page.keyboard.press('Escape')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'login')
    assert.deepEqual(await frame.boundingBox(), before, 'closing a tool menu restores the same player')
    if (!hash) {
      await observeStage(page)
      await page.tap('#login')
      await page.fill('#nickname', 'Sora')
      await page.tap('#joinform [value="#73f7ce"]')
      await page.waitForSelector('#joinform button:enabled.primary')
      // Switch panels in the same turn, before the server can confirm the seat.
      await page.evaluate(() => {
        document.querySelector('#joinform').requestSubmit()
        document.querySelector('#settings').click()
      })
      await page.waitForSelector('#login.joined')
      assert.ok(await page.isVisible('#language'))
      assert.equal(await page.evaluate(() => window.studioView.palette.manual), '#73f7ce')
      assert.equal(await page.evaluate(() => window.studioView.room.self.color), '#73f7ce')
      await page.tap('#close')
    }
    await page.setViewportSize({ width: 480, height: 320 })
    await page.addStyleTag({ content: ':root { --safe-left: 44px; --safe-right: 44px; }' })
    await page.tap('#settings')
    await check()
    await page.close()
  }
}
async function playlistDock() {
  const page = await visit(1440, 900, false, '#i9igSuaWcE4?t=833')
  await mockPlayer(page, 833)
  const frame = await page.locator('#ytstage').elementHandle()
  const before = await frame.boundingBox()
  await page.click('#songs')
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [390, 844],
    [844, 390],
    [320, 568],
    [480, 320],
    [820, 1180],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const box = (selector) => document.querySelector(selector).getBoundingClientRect()
      const menu = box('#panel')
      const bar = box('#transport')
      const player = box('#ytstage')
      const list = box('#programs')
      const track = box('.chapters [data-chapter="833"][aria-current="true"]')
      return (
        document.querySelector('#venue').clientWidth === innerWidth &&
        Math.abs(menu.left - bar.left) < 1 &&
        bar.top - menu.bottom > 0 &&
        bar.top - menu.bottom < 14 &&
        menu.top >= 0 &&
        menu.right <= innerWidth &&
        (player.bottom <= menu.top || player.left >= menu.right) &&
        track.top >= list.top &&
        track.bottom <= list.bottom
      )
    })
  }
  await page.click('#playback')
  assert.equal(await page.getAttribute('#playback', 'data-state'), 'playing')
  await page.click('#songs')
  assert.equal(await page.isVisible('#panel'), false)
  assert.deepEqual(await frame.boundingBox(), before, 'closing restores the same player in place')
  await page.setViewportSize({ width: 480, height: 320 })
  await page.addStyleTag({ content: ':root { --safe-left: 52px; --safe-right: 52px; --safe-bottom: 21px; }' })
  await page.mouse.move(8, 150)
  await page.click('#songs')
  const box = await frame.boundingBox()
  const menu = await page.locator('#panel').boundingBox()
  assert.ok(box.x >= menu.x + menu.width && box.x + box.width <= 480 - 52,
    'the open playlist leaves the full player inside the right safe area')
  assert.ok(box.width >= 200 && box.height >= 200)
  await page.click('#close')
  await validate(page, 'landscape phone after closing playlist')
  await page.close()
}
async function debutChapters() {
  const page = await visit(390, 844, true, '#AMzDN9SFJvw?t=2013')
  await mockPlayer(page, 0)
  assert.equal(await page.textContent('#title'), 'Booo!')
  assert.equal(await page.textContent('#duration'), '1:24:20')
  await page.tap('#songs')
  const list = page.locator('.chapters[data-video="AMzDN9SFJvw"]')
  assert.equal(await list.locator('[data-chapter]').count(), 15)
  assert.equal(await list.locator('[aria-current=true]').getAttribute('data-chapter'), '2013')
  await list.locator('[data-chapter="3968"]').tap()
  assert.equal(await page.evaluate(() => window.mockPlayer.seconds), 3968)
  assert.equal(await page.textContent('#title'), 'スパークル')
  await validate(page, 'debut chapter on phone')
  await page.tap('#songs')
  await page.locator('.choice').getByText('ののの音々ネ！', { exact: true }).tap()
  await page.waitForFunction(() => window.loaded === 'SJ-MTir6zNU')
  assert.equal(await page.textContent('#title'), 'ののの音々ネ！')
  await page.evaluate(() => { window.mockPlayer.seconds = 112 })
  await page.waitForFunction(() => document.querySelector('#spill').style.getPropertyValue('--side') === '#361584')
  await page.close()
}
async function newConcerts() {
  const page = await visit(1280, 900, false, '#N6iEdW5cpzk')
  await observeStage(page)
  // Before the API binds, starting a new video or chapter builds the embed URL.
  async function source(id, start, title) {
    const src = new URL(await page.getAttribute('#ytstage', 'src'))
    assert.equal(src.pathname, '/embed/' + id)
    assert.equal(Number(src.searchParams.get('start')), start)
    assert.ok(!src.searchParams.has('end'))
    assert.equal(await page.textContent('#title'), title)
    assert.equal(await page.locator('#venue.portrait').count(), id === 'N6iEdW5cpzk' ? 1 : 0)
    await validate(page, 'song ' + id)
    // Only the two wide rose broadcasts extend the lower audience rows.
    // Check the actual mesh and UV mapping through the switch back to blue.
    const extended = ['i9igSuaWcE4', 'Gv52cL0bmTk'].includes(id)
    await page.waitForFunction((expected) => {
      const { stage, canvas } = window.studioView
      return canvas.classList.contains('terraces') === expected &&
        stage.root.getObjectByName('stage-apron').visible === !expected
    }, extended)
    if (extended || id === '2nFCvxTjr-Q') {
      const projection = await page.evaluate(() => {
        const { stage, renderer } = window.studioView
        const { map } = stage.root.getObjectByName('studio-backdrop').material
        return [map.repeat.x, map.offset.x, renderer.getContext().getError()]
      })
      assert.deepEqual(projection, extended ? [1, 0, 0] : [2, -1, 0], 'studio projection ' + id)
    }
  }
  await source('N6iEdW5cpzk', 5992, 'きゅうくらりん')
  await page.click('#songs')
  await page.click('[data-group="horizontal"]')
  await page.locator('.choice').filter({ hasText: '70万人耐久' }).click()
  await source('tIBG9ymUNFU', 3908, 'ひゅるりらぱっぱ')
  // Compare the rendered rig with the front shot's 1280-wide landmarks.
  // Isolate the wall so a sweeping spotlight cannot pass as a white post.
  await page.waitForFunction(() => !!window.studioView.stage.root.getObjectByName('lilac-backdrop'))
  const roof = await page.evaluate(() => {
    const { stage, renderer, camera, canvas } = window.studioView
    const screen = document.getElementById('ytstage').getBoundingClientRect()
    const view = canvas.getBoundingClientRect()
    const gl = renderer.getContext()
    renderer.render(stage.root.getObjectByName('lilac-backdrop'), camera)
    const scale = gl.drawingBufferWidth / view.width
    const row = new Uint8Array(gl.drawingBufferWidth * 4)
    const y = gl.drawingBufferHeight - Math.ceil((screen.top - view.top) * scale)
    gl.readPixels(0, y, row.length / 4, 1, gl.RGBA, gl.UNSIGNED_BYTE, row)
    const center = screen.left - view.left + screen.width / 2
    const red = (offset) => row[4 * Math.floor((center + (screen.width * offset) / 1280) * scale)]
    return [-1, 1].map((side) => ({
      supports: [380, 405, 568, 592].map((x) => red(side * x)),
      gaps: [230, 392, 580].map((x) => red(side * x)),
    }))
  })
  for (const { supports, gaps } of roof) {
    assert.ok(Math.min(...supports) > 150, 'uprights reach the video ' + supports)
    assert.ok(Math.max(...gaps) < 142, 'no extra panels or doubled supports ' + gaps)
  }
  for (const [id, start, title] of [
    ['N6iEdW5cpzk', 5992, 'きゅうくらりん'],
    ['tIBG9ymUNFU', 3822, 'ひゅるりらぱっぱ'],
    ['i9igSuaWcE4', 833, '不可幸力'],
    ['Gv52cL0bmTk', 990, '長く短い祭'],
    ['2nFCvxTjr-Q', 5578, 'Princess Viral'],
  ]) {
    await page.click('#songs')
    await page.click(id === 'N6iEdW5cpzk' ? '[data-group="vertical"]' : '[data-group="horizontal"]')
    const chapters = page.locator(`.chapters[data-video="${id}"]`)
    await chapters.locator('summary').click()
    await chapters.locator(`[data-chapter="${start}"]`).click()
    await source(id, start, title)
  }

  // Once bound, the player switches via loadVideoById without updating iframe.src.
  await mockPlayer(page, 0)
  await page.click('#playback')
  await page.evaluate(() => window.mockPlayer.update(window.YT.PlayerState.ENDED))
  await page.waitForFunction(() => window.loaded === 'qKUB-P6qfAU')
  assert.equal(await page.evaluate(() => window.mockPlayer.seconds), 358)
  assert.equal(await page.textContent('#title'), '残響散歌')
  await page.evaluate(() => {
    window.refuseVideo = 'DD882w-CWFI'
    window.mockPlayer.update(window.YT.PlayerState.ENDED)
  })
  await page.waitForFunction(() => window.loaded === 'N6iEdW5cpzk')
  assert.equal(await page.textContent('#title'), 'きゅうくらりん')
  await replayChat(page)
  await page.close()
}
async function replayChat(page) {
  await page.evaluate(() => window.mockPlayer.pauseVideo())
  await page.click('#songs')
  await page.click('[data-group="vertical"]')
  await page.locator('.choice').filter({ hasText: '今宵歌い狂う' }).click()
  assert.equal(await page.evaluate(() => window.loaded), 'N6iEdW5cpzk')
  await page.evaluate(() => window.mockPlayer.pauseVideo())
  await page.click('#settings')
  await page.uncheck('#quiet')
  await page.click('.replay-chat > summary')
  const messages = [
    { time: 5992, author: 'Lumi', text: '<i>安可</i>' },
    { time: 6002, author: 'Nova', text: '第二句' },
    { time: 6130, author: 'Nova', text: '下一首' },
  ]
  const load = (videoId) =>
    page.setInputFiles('#replay-file', {
      name: 'replay.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ videoId, messages })),
    })
  assert.equal(
    await page.getAttribute('#replay-watch', 'href'),
    'https://www.youtube.com/watch?v=N6iEdW5cpzk',
  )
  await load('tIBG9ymUNFU')
  await page.waitForSelector('#replay-status.error')
  assert.ok(await page.isHidden('#replay-remove'))
  await load('N6iEdW5cpzk')
  await page.waitForSelector('#replay-remove')
  assert.match(await page.textContent('#replay-status'), /3/)
  await page.click('#close')

  const bubbles = page.locator('#audience-chat .remark')
  const first = bubbles.filter({ hasText: '安可' })
  assert.equal(await bubbles.count(), 0, 'a paused player holds the first message')
  await page.click('#playback')
  await first.waitFor()
  assert.equal(await first.locator('small').textContent(), '本機回放')
  assert.equal(await first.locator('strong').textContent(), 'Lumi')
  assert.equal(await first.locator('span').textContent(), messages[0].text)
  assert.equal(await first.locator('i').count(), 0)
  await page.click('#playback')
  await page.click('#forward')
  await first.waitFor({ state: 'detached' })
  assert.equal(await bubbles.count(), 0, 'a paused seek clears old speech and waits for playback')
  await page.click('#playback')
  await bubbles.filter({ hasText: '第二句' }).waitFor()
  await page.click('#rewind')
  await first.waitFor()
  assert.equal(await bubbles.count(), 1, 'rewinding can show the same message again')
  await page.click('#songs')
  await page.click('.chapters[data-video="N6iEdW5cpzk"] [data-chapter="6130"]')
  await bubbles.filter({ hasText: '下一首' }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.mockPlayer.seeks), [6002, 5992, 6130])

  await page.click('#songs')
  await page.click('[data-group="horizontal"]')
  await page.locator('.choice').filter({ hasText: '70万人耐久' }).click()
  assert.equal(await page.evaluate(() => window.loaded), 'tIBG9ymUNFU')
  assert.equal(await bubbles.count(), 0)
  await page.click('#settings')
  await page.click('.replay-chat > summary')
  assert.equal(
    await page.getAttribute('#replay-watch', 'href'),
    'https://www.youtube.com/watch?v=tIBG9ymUNFU',
  )
  assert.equal(await page.textContent('#replay-status'), '')
  assert.ok(await page.isHidden('#replay-remove'))
  await load('tIBG9ymUNFU')
  await page.click('#replay-remove')
  assert.equal(await page.textContent('#replay-status'), '')
  assert.ok(await page.isHidden('#replay-remove'))
  await page.check('#replay-follow')
  await page.setInputFiles('#replay-file', [
    {
      name: 'live.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('videoId,time,author,text\ntIBG9ymUNFU,1:05:08,夏,橫場'),
    },
    {
      name: 'vertical.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ videoId: 'N6iEdW5cpzk', messages })),
    },
  ])
  await page.waitForSelector('#replay-clear')
  assert.match(await page.textContent('#replay-status'), /2 部/)
  await page.click('#close')
  await page.click('#songs')
  await page.click('[data-group="vertical"]')
  await page.locator('.choice').filter({ hasText: '今宵歌い狂う' }).click()
  await first.waitFor()
  assert.equal(await bubbles.count(), 1)
  await page.click('#songs')
  await page.click('[data-group="horizontal"]')
  await page.locator('.choice').filter({ hasText: '70万人耐久' }).click()
  await bubbles.filter({ hasText: '橫場' }).waitFor()
  assert.equal(await bubbles.count(), 1)
  await page.click('#settings')
  await page.click('.replay-chat > summary')
  await page.click('#replay-clear')
  assert.equal(await page.textContent('#replay-status'), '')
  assert.equal(await bubbles.count(), 0)
}
async function join(page, name, color) {
  await page.click('#login')
  await page.fill('#nickname', name)
  await page.click('input[value="' + color + '"]')
  await page.click('#joinform button')
  await page.locator('#login.joined').waitFor()
  assert.equal(await page.textContent('#login'), name)
}
async function checkCrowdSignals(page, touch = false) {
  await observeStage(page)
  // A stick can be just below the player, inside the floor blur. Check
  // that only the scenery is in the framebuffer when it is sampled.
  const passes = await page.evaluate(() => {
    const view = window.studioView
    const { renderer, crowd } = view
    const order = []
    const copy = renderer.copyFramebufferToTexture
    const arm = crowd.root.children.find((mesh) => mesh.visible && mesh.material.defines.ARM)
    const before = arm.onBeforeRender
    try {
      renderer.copyFramebufferToTexture = function (...args) {
        order.push('stage')
        return copy.apply(this, args)
      }
      arm.onBeforeRender = () => order.push(renderer.autoClear ? 'cleared' : 'foreground')
      view.draw(performance.now())
      return order
    } finally {
      renderer.copyFramebufferToTexture = copy
      arm.onBeforeRender = before
    }
  })
  assert.deepEqual(passes, ['stage', 'foreground'])
  // Finish with the first-person wave for the phone rotation check.
  for (const [shortcut, kind] of [
    ['3', 'clap'],
    ['2', 'heart'],
    ['4', 'star'],
    ['1', 'wave'],
  ]) {
    if (touch) await page.tap(`[data-kind="${kind}"]`)
    else await page.keyboard.press(shortcut)
    await page.waitForFunction((key) => {
      const { lights, crowd } = window.studioView
      if (key === 'wave') return lights.reactions.x > 0 && lights.reactions.x < 1
      if (!crowd.root.getObjectByName('audience-lights')?.visible) return false
      if (key === 'star') return lights.burstAge > 0 && lights.burstAge < 2.3
      if (key === 'heart') return lights.reactions.y > 0 && lights.reactions.y < 1
      return lights.handClap.x > 0 && lights.handClap.y > 0
    }, kind)
    assert.equal(await page.locator('#fx > *').count(), 0, kind + ' stays in the audience')
  }
}
async function checkActions(page) {
  await checkCrowdSignals(page)
  await page.evaluate(() => {
    for (let i = 0; i < 12; i++) document.querySelector('[data-kind=heart]').click()
  })
  assert.equal(await page.locator('#fx > *').count(), 0, 'rapid taps do not add overlays')
  // Count actual crowd triggers, independent of local button animations and
  // network throttling. Leave the real light and crowd updates running.
  await page.evaluate(() => {
    const { lights } = window.studioView
    const react = lights.react
    window.cheerCalls = []
    lights.react = function (kind) {
      window.cheerCalls.push(kind)
      react.call(this, kind)
    }
  })
  const count = () => page.evaluate(() => window.cheerCalls.length)
  await page.click('#settings')
  await page.check('#reduce')
  await page.click('#close')
  await page.waitForFunction(() => {
    const { lights, crowd } = window.studioView
    return (
      lights.reactions.x === 3 &&
      lights.reactions.y === 0 &&
      lights.reactions.z === 0 &&
      lights.burstAge === Infinity &&
      lights.handClap.lengthSq() === 0 &&
      !crowd.root.getObjectByName('audience-lights').visible
    )
  })
  for (const key of ['1', '2', '3', '4']) await page.keyboard.press(key)
  assert.equal(await count(), 0, 'reduced motion prevents new crowd effects')
  assert.equal(await page.locator('#fx > *').count(), 0)
  await page.click('#settings')
  await page.uncheck('#reduce')
  await page.click('#close')

  // A long press stops on release, without an extra click on pointerup.
  const claps = page.locator('[data-kind=clap]')
  await claps.click()
  assert.equal(await count(), 1)
  await claps.hover()
  await page.mouse.down()
  await page.waitForFunction(() => window.cheerCalls.length >= 3)
  const beforeRelease = await count()
  await page.mouse.up()
  await page.waitForTimeout(800)
  assert.equal(await count(), beforeRelease, 'a held clap stops when released')
  assert.ok(!(await claps.evaluate((b) => b.classList.contains('holding'))))
  await page.mouse.down()
  await page.mouse.move(9, 9)
  await page.mouse.up()
  assert.equal(await count(), beforeRelease, 'moving off a pending long press cancels it')
  await page.keyboard.down('3')
  await page.waitForFunction(() => !!document.querySelector('[data-kind=clap].holding'))
  await page.keyboard.press('Escape')
  await page.keyboard.up('3')
  assert.ok(!(await claps.evaluate((b) => b.classList.contains('holding'))))
  assert.ok(await page.evaluate(() => window.cheerCalls.every((kind) => kind === 'clap')))
  await page.evaluate(() => {
    delete window.studioView.lights.react
    delete window.cheerCalls
  })
  await page.waitForFunction(() => window.studioView.lights.handClap.lengthSq() === 0)
  assert.equal(await page.locator('#fx > *').count(), 0)
}
// Let Chromium commit the resized cross-origin iframe's hit-test area.
async function settleSeatMenu(page) {
  await page.evaluate(() => new Promise((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  ))
}

async function validate(page, label) {
  const issues = await page.evaluate(() => {
    const player = document.querySelector('#ytstage')
    const screen = player.getBoundingClientRect()
    const venue = document.querySelector('#venue').getBoundingClientRect()
    const issues = []
    // Perspective introduces subpixel rounding. Check both the original
    // player aspect and the projected envelope against the full frame.
    if (Math.abs(screen.width - player.offsetWidth) > 0.5 || Math.abs(screen.height - player.offsetHeight) > 0.5)
      issues.push('projected screen dimensions changed')
    const spill = document.querySelector('#spill')
    const edge = spill.getBoundingClientRect()
    const glow = spill.querySelector('.floor-glow')
    if (['left', 'right', 'top', 'bottom'].some((side) => edge[side] !== screen[side]))
      issues.push('venue lights do not follow the player')
    if (glow.getClientRects().length) issues.push('flat floor glow covering the WebGL audience')
    if (document.querySelector('#venue.portrait')) {
      for (const side of ['::before', '::after']) {
        const wing = getComputedStyle(spill, side)
        if (wing.content === 'none' || wing.maskImage === 'none' || !parseFloat(wing.width))
          issues.push('portrait light missing ' + side)
      }
    }
    if (
      player.offsetWidth < 200 ||
      player.offsetHeight < 200 ||
      screen.left < venue.left - 1e-9 ||
      screen.top < venue.top ||
      screen.right > venue.right + 1 ||
      screen.bottom > venue.bottom + 1
    )
      issues.push('player outside viewport')
    if (Math.abs(screen.left + screen.right - venue.left - venue.right) > 2)
      issues.push('player not centred in the venue')
    if (
      document.querySelector('#venue.portrait') &&
      screen.height >= 368 &&
      player.offsetWidth * 16 !== player.offsetHeight * 9
    )
      issues.push('rounded portrait player can leave a black row')
    if (!document.querySelector('#venue.portrait') && screen.width >= 368 && player.offsetWidth * 9 !== player.offsetHeight * 16)
      issues.push('rounded landscape player can leave a black row')
    const items = [
      ...document.querySelectorAll(
        'header button, footer button, #progress, .brand, #artist, #show, #live-chat, #chat-open, .stage-note',
      ),
    ].filter((b) => b.offsetWidth !== 0 && getComputedStyle(b).visibility !== 'hidden')
    const hit = (a, b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    for (const item of items) {
      const box = item.getBoundingClientRect()
      if (hit(box, screen)) issues.push('overlaps video ' + item.outerHTML.slice(0, 50))
      if (box.left < 0 || box.right > innerWidth + 1 || box.top < 0 || box.bottom > innerHeight + 1)
        issues.push('outside viewport ' + item.outerHTML.slice(0, 50))
      for (const second of items.slice(items.indexOf(item) + 1)) {
        if (hit(box, second.getBoundingClientRect()))
          issues.push('collision ' + item.outerHTML.slice(0, 40) + ' and ' + second.outerHTML.slice(0, 40))
      }
    }
    return issues
  })
  if (issues.length) errors.push(label + ': ' + issues.join(' / '))
}
try {
  const chart = await browser.newPage()
  await chart.goto(url + '/spark.svg')
  const samples = await chart.evaluate(async () => (await import('/tests/diffusion.mjs')).measureDiffusion())
  await chart.close()
  for (const sample of samples) {
    assert.equal(sample.error, 0)
    assert.ok(sample.floor < 110, 'blur the stage below every player')
    if (sample.tilt) {
      assert.ok(sample.far < 110, 'the join follows the raised corner in either side seat')
      assert.equal(sample.below, 255, 'no horizontal blur below the raised corner')
    }
    assert.equal(sample.crowd, 255, 'keep the crowd sharp')
    for (const wing of [sample.left, sample.right])
      assert.ok(sample.portrait || sample.studio ? wing < 110 : wing === 255, 'only soften the intended wings')
  }
  await encore()
  await penlightColors()
  await preshowNotices()
  await toolMenus()
  await playlistDock()
  await personalPlaylist(visit, mockPlayer)
  await beatIdle()
  await landscapePlayer()
  await mobileStage()
  await mobileSeek()
  await penlightSwing()
  await quietPhone()
  await firstVisitTips()
  await sidewaysTips()
  await measuredTempo()
  await recordingStartRecovery()
  await concertChapters()
  await weekendTenChapters()
  await debutChapters()
  await newConcerts()
  const a = await visit(1360, 858)
  await checkActions(a)
  const b = await visit(390, 844, true)
  assert.match(await a.locator('iframe').getAttribute('src'), /qKUB-P6qfAU.*start=358.*end=552/)
  assert.match(await a.locator('#artist').getAttribute('href'), /qKUB-P6qfAU&t=358s/)
  for (const page of [a, b]) {
    const frame = await page.locator('#ytstage').elementHandle()
    for (const index of [0, 1, 2]) {
      await page.locator('#view').press('Enter')
      await settleSeatMenu(page)
      await page.locator('.seat-picker button').nth(index).click()
      await page.waitForSelector('#panel', { state: 'hidden' })
      await validate(page, 'locked seat ' + index)
      assert.ok(await frame.evaluate((node) => node.isConnected), 'switching seats keeps the player')
      assert.equal(await page.locator('#screen').evaluate((node) => !!node.style.transform), index === 1)
      await page.locator('#view').press('Enter')
      await settleSeatMenu(page)
      assert.equal(await page.locator('.seat-picker button').nth(index).getAttribute('aria-pressed'), 'true')
      await page.locator('.choice').first().click()
      await page.waitForSelector('#panel', { state: 'hidden' })
    }
  }
  await a.click('#view')
  assert.equal(await a.inputValue('#lift'), '66')
  await a.press('#lift', 'ArrowDown')
  await a.click('#close')
  await a.click('#view')
  assert.equal(await a.inputValue('#lift'), '64')
  await a.click('#close')
  await a.click('[data-kind=wave]')
  await a.waitForSelector('#penlight:visible')
  await validate(a, 'first-person wave')
  assert.ok(
    await a.locator('#ytstage').evaluate((player) => {
      const box = player.getBoundingClientRect()
      return [box.left + 2, box.x + box.width / 2, box.right - 2].every((x) =>
        [box.top + 2, box.y + box.height / 2, box.bottom - 2].every(
          (y) => document.elementFromPoint(x, y) === player,
        ),
      )
    }),
    'the player and its controls remain accessible during a wave',
  )
  await join(a, 'Nova', '#ff79ad')
  await join(b, '海星', '#73f7ce')
  assert.equal(await b.locator('#attendees').count(), 0)
  await observeStage(b)
  await b.waitForFunction(() => window.studioView.room.members.some(({ name }) => name === 'Nova'))
  await b.tap('#settings')
  await b.check('#reduce')
  await b.tap('#close')
  await a.click('[data-kind=heart]')
  const remoteHeart = b.locator('.tag').filter({ hasText: 'Nova · 愛心' })
  await remoteHeart.waitFor()
  assert.equal(await remoteHeart.evaluate((node) => node.getAnimations().length), 0)
  assert.equal(await b.locator('#fx > :not(.tag)').count(), 0)
  await b.tap('#settings')
  await b.uncheck('#reduce')
  await b.tap('#close')
  await b.tap('[data-kind=clap]')
  await a.locator('.tag').filter({ hasText: '海星 · 拍手' }).waitFor()
  assert.equal(await a.locator('#fx > :not(.tag)').count(), 0)
  await a.keyboard.press('h')
  await a.click('#show')
  await a.click('#settings')
  const original = await a.locator('iframe').elementHandle()
  for (const [code, name] of [
    ['ja', '一人称'],
    ['en', 'First person'],
    ['ko', '1인칭'],
    ['zh-Hant', '第一人稱'],
  ]) {
    await a.selectOption('#language', code)
    assert.equal(await a.locator('html').getAttribute('lang'), code)
    assert.equal(await a.textContent('#view span'), name)
    assert.equal(await a.textContent('#login'), 'Nova')
    assert.ok(await original.evaluate((el) => el.isConnected))
  }
  assert.equal(await a.isChecked('#mic'), false)
  await a.evaluate(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        throw new DOMException('Test', 'NotAllowedError')
      },
    })
  })
  await a.click('#mic')
  await a.getByText('無法使用麥克風，可改用手動打拍。').waitFor()
  assert.equal(await a.isChecked('#mic'), false)
  await a.evaluate(() => {
    const now = performance.now.bind(performance)
    let t = now()
    performance.now = () => t
    for (let i = 0; i < 4; i++) {
      document.querySelector('#tap-tempo').click()
      t += 500
    }
    performance.now = now
  })
  assert.equal(await a.textContent('#tempo'), '120 BPM')
  assert.equal(await a.textContent('#follow span'), '120 BPM')
  assert.ok(await a.isVisible('#beat-meter'))
  await a.click('#reset-tempo')
  assert.equal(await a.textContent('#follow span'), '節拍')
  assert.equal(await a.textContent('#tempo'), '171 BPM')
  assert.ok(await a.isHidden('#beat-meter'))
  assert.ok(await a.isChecked('[name=mood][value=auto]'))
  await a.check('[name=mood][value=ice]')
  await a.selectOption('#language', 'en')
  assert.equal((await a.textContent('#stick-color')).trim(), 'Color')
  assert.ok(await a.isChecked('[name=mood][value=ice]'))
  await a.selectOption('#language', 'zh-Hant')
  await a.click('#reduce')
  await a.click('#ambient')
  assert.ok(await a.isHidden('#moods'))
  await a.keyboard.press('Escape')
  await a.click('#songs')
  await a.click('[data-group="stage"]')
  await a.locator('.choice').filter({ hasText: 'IRIS OUT' }).click()
  await assertConcertSource(a)
  await a.click('#login')
  await a.click('.secondary')
  await b.waitForFunction(() => window.studioView.room.members.length === 1)
  for (const page of [a, b]) {
    await page.click('#songs')
    await page.click('[data-group="vertical"]')
    await page.locator('.choice').filter({ hasText: '直式歌回' }).click()
    assert.match(await page.locator('#ytstage').getAttribute('src'), /embed\/DD882w-CWFI/)
    await page.waitForFunction(() => {
      const { width, height } = document.querySelector('#ytstage').getBoundingClientRect()
      return height >= 200 && Math.abs(width - (height * 9) / 16) <= 0.5
    })
    await validate(page, page === a ? 'portrait desktop' : 'portrait mobile')
    await checkSpeakers(page, 'portrait ' + page.viewportSize().width)
  }
  assert.equal(await a.isVisible('#live-chat'), false, 'quiet entry leaves the stage at full width')
  await a.click('#chat-toggle')
  const chat = new URL(await a.locator('#chat-frame').getAttribute('src'))
  assert.equal(chat.origin + chat.pathname, 'https://www.youtube.com/live_chat')
  assert.equal(chat.searchParams.get('v'), 'DD882w-CWFI')
  assert.equal(chat.searchParams.get('embed_domain'), new URL(url).hostname)
  const frames = await a.locator('#ytstage, #chat-frame').elementHandles()
  for (const close of ['#chat-close', '#chat-toggle']) {
    await a.click(close)
    assert.equal(await a.isVisible('#live-chat'), false)
    await a.click('#chat-toggle')
    assert.ok(await a.isVisible('#chat-frame'))
    for (const frame of frames) assert.ok(await frame.evaluate((el) => el.isConnected))
  }
  assert.equal(await b.locator('#chat-frame').count(), 0)
  assert.ok(await b.isVisible('#chat-open'))
  assert.equal(await b.getAttribute('#chat-open', 'href'), 'https://www.youtube.com/watch?v=DD882w-CWFI')
  assert.equal(await a.locator('#chat-login, script[src*="accounts.google"]').count(), 0)
  await a.click('#chat-preview')
  await a.locator('.remark').first().waitFor()
  assert.equal(await a.locator('.remark small').first().textContent(), '預覽')
  assert.equal(await a.isVisible('#live-chat'), false)
  await a.click('#chat-toggle')
  const mobilePlayer = await b.locator('#ytstage').elementHandle()
  // The reduced-motion loop intentionally skips animation frames. A
  // rotation must still refit the speakers at the same time as the iframe.
  await b.tap('#settings')
  await b.check('#reduce')
  await b.tap('#close')
  for (const [width, height] of [
    [878, 822],
    [626, 813],
    [390, 844],
    [844, 390],
    [320, 568],
    [667, 375],
    [393, 852],
  ]) {
    await b.setViewportSize({ width, height })
    await b.waitForFunction(() => {
      const frame = document.querySelector('#ytstage').getBoundingClientRect()
      return Math.abs(frame.left + frame.right - innerWidth) <= 1
    })
    await validate(b, 'portrait ' + width + 'x' + height)
    await checkSpeakers(b, width + 'x' + height)
    const { width: w, height: h, y } = await b.locator('#ytstage').boundingBox()
    assert.equal(w * 16, h * 9, 'native player keeps exact 9:16')
    if (width > height && height < 540) {
      assert.ok(height - y - h > y, 'leave more space for the front of the stage than the ceiling')
    }
    assert.ok(await mobilePlayer.evaluate((el) => el.isConnected), 'rotation preserves the player')
  }
  await b.tap('#settings')
  await b.uncheck('#reduce')
  await b.selectOption('#language', 'ko')
  await b.tap('#close')
  await b.tap('#hide')
  await b.tap('#show')
  await validate(b, 'Korean phone controls')
  await b.tap('#songs')
  await b.tap('[data-group="other"]')
  await b.fill('#stream-url', 'https://www.youtube.com.invalid/live/DD882w-CWFI')
  await b.tap('#play-track')
  assert.ok(await b.isVisible('#stream-error'))
  await b.fill('#stream-url', 'https://www.youtube.com/live/abcdef12345?si=removed')
  await b.selectOption('#stream-layout', 'landscape')
  await b.tap('#play-track')
  assert.equal(new URL(b.url()).hash, '#live/landscape/abcdef12345')
  assert.match(await b.getAttribute('#ytstage', 'src'), /youtube\.com\/embed\/abcdef12345\?/)
  assert.equal(await b.getAttribute('#chat-open', 'href'), 'https://www.youtube.com/watch?v=abcdef12345')
  await b.reload({ waitUntil: 'domcontentloaded' })
  await b.waitForSelector('#chat-open')
  assert.equal(await b.locator('#venue.portrait').count(), 0)
  assert.equal((await b.textContent('#artist')).trim(), 'YouTube')
  await validate(b, 'custom horizontal live link')
  await b.tap('#songs')
  await b.tap('[data-group="other"]')
  await b.tap('[data-action="add"]')
  await b.fill('#stream-url', 'https://youtu.be/E_DAFCbFGzs?t=9m50s')
  await b.tap('#play-track')
  await assertConcertSource(b, 590)
  await b.close()
  await a.click('#songs')
  await a.click('[data-group="horizontal"]')
  await a.locator('.choice').filter({ hasText: '残響散歌' }).click()
  await a.locator('#panel').waitFor({ state: 'hidden' })
  assert.equal(new URL(a.url()).hash, '#qKUB-P6qfAU')
  await a.locator('#chat-frame').waitFor({ state: 'detached' })
  assert.match(await a.locator('#ytstage').getAttribute('src'), /embed\/qKUB-P6qfAU/)
  assert.equal(await a.isVisible('#chat-toggle'), false)
  await a.locator('#arena.studio').waitFor()
  console.log('Two-way cheers, login, logout and settings passed.')
  const viewports = [
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [690, 622],
    [921, 827],
    [910, 610],
    [820, 1180],
    [772, 650],
    [704, 465],
    [640, 390],
    [393, 852],
    [366, 740],
    [360, 640],
    [320, 568],
    [667, 375],
    [480, 320],
    [844, 390],
  ]
  for (const [w, h] of viewports) {
    console.log('Testing', w, h)
    await a.setViewportSize({ width: w, height: h })
    await a.locator('#stick-color').press('Enter')
    await a.waitForSelector('#panel.dock-menu #stick-picker')
    assert.ok(await a.evaluate(() => {
      const video = document.querySelector('#ytstage').getBoundingClientRect()
      const menu = document.querySelector('#panel').getBoundingClientRect()
      return video.right <= menu.left + 1 || video.bottom <= menu.top + 1
    }), 'color picker clears the player at ' + w + 'x' + h)
    await a.keyboard.press('Escape')
    assert.equal(await a.evaluate(() => document.activeElement.id), 'stick-color')
    for (const camera of [0, 1, 2, 3, 4, 5]) {
      await a.locator('#view').press('Enter')
      const options = a.locator('.choice')
      assert.equal(await options.count(), 6, 'camera options')
      // Chromium routes input to the cross-origin player in a different
      // process. Let it commit the new hit-test region before the click.
      await a.evaluate(
        () =>
          new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
          ),
      )
      assert.ok(
        await a.evaluate(() => {
          const screen = document.querySelector('#ytstage').getBoundingClientRect()
          const panel = document.querySelector('#panel').getBoundingClientRect()
          const dock = document.querySelector('.views').getBoundingClientRect()
          const header = document.querySelector('header').getBoundingClientRect()
          const anchored = dock.top < header.bottom ? panel.top >= dock.bottom : panel.bottom <= dock.top
          return anchored && (screen.right <= panel.left + 1 || screen.bottom <= panel.top + 1)
        }),
        'camera panel opens by its dock without covering the player',
      )
      await options.nth(camera).click()
      await a.locator('#panel').waitFor({ state: 'hidden' })
      await a.waitForTimeout(150)
      await validate(a, w + 'x' + h + ' camera ' + camera)
    }
  }
  console.log(
    `Room, language and rhythm controls checked. Player tested at ${viewports.length} sizes and 6 viewpoints.`,
  )
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
