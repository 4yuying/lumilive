import assert from 'node:assert/strict'

// Use two separate contexts. The only way these listeners exchange a
// playlist is the link copied by the first one.
export async function personalPlaylist(visit, mockPlayer) {
  const a = await visit(1280, 820, false, '#88dUBcRyO8w')
  await mockPlayer(a, 12)
  await a.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (link) => {
          window.copied = link
        },
      },
    }),
  )
  await a.click('#playback')
  await a.click('#songs')
  await a.click('[data-group=other]')
  const action = (page, name) => page.locator('[data-action="' + name + '"]')
  async function add(name, seconds, scene, color) {
    if (await action(a, 'add').count()) await action(a, 'add').click()
    await a.fill('#stream-url', 'https://youtu.be/E_DAFCbFGzs?si=discard-me&t=' + seconds)
    await a.fill('#stream-title', name)
    await a.check('[name=scene][value="' + scene + '"]')
    await a.check('[name=sticks][value="' + color + '"]')
    await a.click('#append-track')
  }
  await add('HYPE SEEKER', 590, 'rose', '#73f7ce')
  await add('Princess Viral', 769, 'night', '#ff79ad')
  assert.equal(await a.textContent('#title'), 'Princess Viral')
  assert.equal(
    await a.evaluate(() => window.mockPlayer.seconds),
    12,
    'queueing leaves current playback untouched',
  )
  assert.equal(await a.locator('.queue-item').count(), 2)
  await action(a, 'more').nth(1).click()
  await action(a, 'up').click()
  const names = (p) => p.locator('.queue-item strong').allTextContents()
  assert.deepEqual(await names(a), ['Princess Viral', 'HYPE SEEKER'])
  await action(a, 'remove').click()
  assert.deepEqual(await names(a), ['HYPE SEEKER'])
  await a.click('.undo-track')
  assert.deepEqual(await names(a), ['Princess Viral', 'HYPE SEEKER'])
  await action(a, 'add').click()
  await a.fill('#stream-title', '還在輸入')
  await a.evaluate(() => window.mockPlayer.update(window.YT.PlayerState.ENDED))
  await a.waitForFunction(() => window.mockPlayer.seconds === 769)
  assert.equal(await a.inputValue('#stream-title'), '還在輸入')
  await a.click('#queue-back')
  await action(a, 'next').click()
  await a.waitForFunction(() => window.mockPlayer.seconds === 590)
  assert.equal(await a.textContent('#title'), 'HYPE SEEKER')
  await a.evaluate(() => (window.mockPlayer.seconds = 603))
  await a.waitForFunction(() => document.querySelector('#elapsed').textContent === '10:03')
  const frame = await a.locator('#ytstage').elementHandle()
  await a.click('#songs')
  await action(a, 'more').nth(1).click()
  await action(a, 'edit').click()
  assert.ok(await a.isChecked('[name=scene][value=rose]'))
  assert.ok(await a.isChecked('[name=sticks][value="#73f7ce"]'))
  await a.check('[name=scene][value=studio]')
  await a.locator('#custom-stick').evaluate((input) => {
    input.value = '#33ee21'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await a.click('#play-track')
  assert.ok(await frame.evaluate((el) => el.isConnected))
  assert.equal(await a.getAttribute('#playback', 'data-state'), 'playing')
  assert.equal(await a.evaluate(() => window.mockPlayer.seconds), 603)
  assert.match(a.url(), /scene=studio&sticks=33ee21/)
  await action(a, 'share').click()
  const share = new URL(await a.evaluate(() => window.copied))
  assert.equal(share.search, '')
  assert.ok(!share.href.includes('discard-me'))
  assert.ok(share.hash.includes('t=769'))
  assert.ok(share.hash.includes('list='))
  const b = await visit(390, 844, true, share.hash)
  await mockPlayer(b, 0)
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 769)
  assert.equal(await b.textContent('#title'), 'Princess Viral')
  await b.tap('#songs')
  assert.deepEqual(await names(b), await names(a))
  assert.equal(await b.locator('.queue-item.selected').count(), 1)
  await action(b, 'next').tap()
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 590)
  await b.waitForFunction(() => document.body.style.getPropertyValue('--stick') === '#33ee21')
  await b.tap('#songs')
  await action(b, 'more').nth(1).tap()
  await action(b, 'edit').tap()
  await b.check('[name=scene][value=lilac]')
  await b.check('[name=sticks][value=auto]')
  await b.fill('#stream-title', '聽眾 B <em>♪</em>')
  await b.tap('#play-track')
  assert.equal(await b.locator('.queue-item strong em').count(), 0)
  assert.equal(await b.textContent('#title'), '聽眾 B <em>♪</em>')
  assert.equal(await a.textContent('#title'), 'HYPE SEEKER')
  assert.equal(await a.evaluate(() => document.body.style.getPropertyValue('--stick')), '#33ee21')
  await b.reload({ waitUntil: 'domcontentloaded' })
  await b.waitForSelector('#cheers .bubble')
  await mockPlayer(b, 0)
  // Exercise the original looping mode explicitly after a reload.
  await b.tap('#settings')
  await b.uncheck('#enable-encore')
  await b.tap('#close')
  await b.tap('#songs')
  assert.deepEqual(await names(b), ['Princess Viral', '聽眾 B <em>♪</em>'])
  await action(b, 'prev').tap()
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 769)
  await b.evaluate(() => {
    window.loaded = undefined
    window.mockPlayer.update(0)
  })
  await b.waitForFunction(() => window.mockPlayer.seconds === 590)
  await b.evaluate(() => window.mockPlayer.update(0))
  await b.waitForFunction(() => window.mockPlayer.seconds === 769)
  assert.equal(await a.evaluate(() => window.mockPlayer.seconds), 603)
  assert.equal(
    await b.evaluate(() => window.loaded),
    'E_DAFCbFGzs',
    'the native ENDED state needs a fresh start time, not playVideo from zero',
  )
  await b.tap('#songs')
  await action(b, 'add').tap()
  await b.tap('#use-current')
  assert.equal(await b.inputValue('#stream-section'), '769')
  assert.ok(await b.isDisabled('#stream-layout'))
  await b.selectOption('#stream-library', 'N6iEdW5cpzk')
  assert.equal(await b.inputValue('#stream-layout'), 'portrait')
  assert.match(await b.inputValue('#stream-url'), /N6iEdW5cpzk&t=5992s/)
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 769)
  await b.selectOption('#stream-library', 'E_DAFCbFGzs')
  assert.equal(await b.inputValue('#stream-layout'), 'landscape')
  await b.selectOption('#stream-section', '590')
  await b.tap('#append-track')
  assert.deepEqual(await names(b), ['Princess Viral', '聽眾 B <em>♪</em>', 'HYPE SEEKER'])
  assert.match(await b.locator('.queue-item small').last().textContent(), /9:50–12:49/)
  await b.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
  )
  await action(b, 'share').tap()
  const fallback = new URL(await b.inputValue('.queue-info input'))
  const links = JSON.parse(new URLSearchParams(fallback.hash.split('?')[1]).get('list'))
  assert.equal(links.length, 3)
  assert.equal(links[2], '#live/landscape/E_DAFCbFGzs?t=590&end=769')
  assert.match(links[1], /scene=lilac/)
  assert.equal(new URLSearchParams(links[1].split('?')[1]).get('name'), '聽眾 B <em>♪</em>')
  await b.locator('.queue-item .choice').last().tap()
  assert.match(b.url(), /t=590&end=769/)
  assert.equal(await b.getAttribute('#progress', 'max'), '179')
  await b.tap('#songs')
  await action(b, 'more').last().tap()
  await action(b, 'edit').tap()
  assert.equal(await b.inputValue('#stream-section'), '590')
  await b.tap('#play-track')
  await b.tap('#close')
  await b.tap('#forward')
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 600)
  await b.evaluate(() => {
    window.loaded = undefined
    window.mockPlayer.seeks = []
    window.mockPlayer.seconds = 769.1
  })
  await b.waitForFunction(() => document.querySelector('#title').textContent === 'Princess Viral')
  assert.equal(await b.evaluate(() => window.mockPlayer.seconds), 769.1)
  assert.deepEqual(await b.evaluate(() => window.mockPlayer.seeks), [])
  assert.equal(await b.evaluate(() => window.loaded), undefined, 'adjacent songs continue without reloading')
  assert.equal(await b.textContent('#title'), 'Princess Viral')

  // A second share opened from the address bar in this very tab must
  // restore the original copy without losing the listener's edits on Back.
  const ownList = await b.evaluate(() => history.state.queue.key)
  await b.goto(share.href, { waitUntil: 'commit' })
  await b.waitForFunction(
    (own) =>
      !location.hash.includes('list=') &&
      !window.mockPlayer &&
      history.state?.queue?.key !== own &&
      document.querySelector('#songs[aria-expanded="false"]'),
    ownList,
  )
  await b.tap('#songs')
  assert.deepEqual(await names(b), ['Princess Viral', 'HYPE SEEKER'])
  await b.goBack({ waitUntil: 'commit' })
  // The hidden panel and color icon are in the initial HTML. Only the
  // bound menu buttons have aria-expanded, so wait for the songs trigger.
  await b.waitForFunction(
    (own) =>
      history.state?.queue?.key === own &&
      document.querySelector('#panel')?.hidden &&
      document.querySelector('#songs[aria-expanded="false"]'),
    ownList,
  )
  await b.tap('#songs')
  assert.deepEqual(await names(b), ['Princess Viral', '聽眾 B <em>♪</em>', 'HYPE SEEKER'])
  await action(b, 'more').first().tap()
  await action(b, 'remove').tap()
  await b.reload({ waitUntil: 'domcontentloaded' })
  await b.waitForSelector('#songs[aria-expanded="false"]')
  await b.tap('#songs')
  assert.deepEqual(
    await names(b),
    ['聽眾 B <em>♪</em>', 'HYPE SEEKER'],
    'reloading keeps a removed track out',
  )
  // The last chapter boundary still applies if the listener skips a talk.
  await action(b, 'add').tap()
  await b.selectOption('#stream-library', '9AmTzWOnS3U')
  // When the keyboard opens, the focused editor must still receive touches
  // and the setlist must stay below the original YouTube frame.
  async function withKeyboard(selector, height) {
    await b.tap(selector)
    await b.setViewportSize({ width: 390, height })
    await b.waitForFunction((selector) => {
      const box = (key) => document.querySelector(key).getBoundingClientRect()
      const field = box(selector)
      const video = box('#ytstage')
      return video.height >= 200 && video.bottom <= box('#panel').top &&
        field.top >= box('#programs').top && field.bottom <= Math.min(innerHeight, box('#programs').bottom) &&
        document.elementFromPoint(field.left + field.width / 2, field.top + field.height / 2)?.matches(selector)
    }, selector)
  }
  await withKeyboard('#stream-url', 398)
  await b.tap('#timeline > summary')
  await b.tap('#fill-marks')
  assert.equal(await b.locator('.mark-list input:checked').count(), 5)
  await withKeyboard('#mark-text', 280)
  await b.fill('#mark-text', '')
  await b.locator('#mark-text').pressSequentially('0:00 HYPE')
  assert.equal(await b.inputValue('#mark-text'), '0:00 HYPE', 'typing H keeps the timeline open')
  await b.fill('#mark-text', '00:00  第一首\n3:15  MC\n7:49  下一首\n15:04 安可')
  await b.locator('.mark-list label').nth(1).tap()
  assert.equal(await b.isDisabled('#stream-title'), true)
  assert.equal(await b.locator('.mark-list input:checked').count(), 3)
  await b.tap('#append-track')
  await b.setViewportSize({ width: 390, height: 844 })
  assert.deepEqual((await names(b)).slice(-3), ['第一首', '下一首', '安可'])
  const times = await b.locator('.queue-item small').allTextContents()
  assert.match(times.at(-3), /0:00–3:15/)
  assert.match(times.at(-2), /7:49–15:04/)
  assert.match(times.at(-1), /15:04–18:15/)
  await b.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }),
  )
  await action(b, 'share').tap()
  const batch = new URL(await b.inputValue('.queue-info input'))
  await a.goto(batch.href, { waitUntil: 'commit' })
  await a.waitForFunction(() => !location.hash.includes('list='))
  await a.click('#songs')
  assert.deepEqual(await names(a), await names(b))
  await a.close()
  await b.close()
  // YouTube stops and rewinds a native embed with an end parameter. A
  // shared queue must keep one continuous player clock at clip boundaries.
  const clips = [
    '#live/landscape/9AmTzWOnS3U?end=5&name=Opening',
    '#live/landscape/9AmTzWOnS3U?t=5&end=11&name=Scene2',
  ]
  const clipPage = await visit(
    390,
    844,
    true,
    clips[0] + '&list=' + encodeURIComponent(JSON.stringify(clips)),
  )
  const src = new URL(await clipPage.getAttribute('#ytstage', 'src'))
  assert.equal(src.searchParams.has('end'), false)
  await mockPlayer(clipPage, 0)
  await clipPage.tap('#settings')
  await clipPage.uncheck('#enable-encore')
  // Exercise immediate looping without the optional pause for the closing animation.
  await clipPage.uncheck('#finale')
  await clipPage.tap('#close')
  await clipPage.tap('#playback')
  await clipPage.evaluate(() => (window.mockPlayer.seconds = 5.1))
  await clipPage.waitForFunction(() => document.querySelector('#title').textContent === 'Scene2')
  await clipPage.evaluate(() => (window.mockPlayer.seconds = 7.3))
  await clipPage.waitForFunction(() => document.querySelector('#elapsed').textContent === '0:02')
  assert.equal(await clipPage.getAttribute('#playback', 'data-state'), 'playing')
  assert.deepEqual(await clipPage.evaluate(() => window.mockPlayer.seeks), [])
  await clipPage.evaluate(() => (window.mockPlayer.seconds = 11.05))
  await clipPage.waitForFunction(() => document.querySelector('#title').textContent === 'Opening')
  assert.deepEqual(await clipPage.evaluate(() => window.mockPlayer.seeks), [0])
  await clipPage.tap('#settings')
  await clipPage.uncheck('#autonext')
  await clipPage.tap('#close')
  await clipPage.evaluate(() => (window.mockPlayer.seconds = 5.1))
  await clipPage.waitForFunction(() => window.mockPlayer.state === 2)
  assert.equal(await clipPage.getAttribute('#playback', 'data-state'), 'ended')
  await clipPage.close()
  console.log(
    'Per-tab queue, visual edits, two timestamps, sharing, undo, looping and draft preservation passed.',
  )
}
