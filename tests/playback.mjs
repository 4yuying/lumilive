import { chromium } from 'playwright'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1330, height: 810 } })
  p.on('pageerror', console.error)
  p.on('console', (m) => {
    if (!['debug', 'info'].includes(m.type())) console.log(m.text().slice(0, 125))
  })
  await p.goto('http://localhost:5197/', { waitUntil: 'domcontentloaded' })
  const save = async (m, time = 1200) => {
    await p.waitForTimeout(time)
    console.log(
      m,
      await p.locator('#spill').getAttribute('style'),
      await p.locator('iframe').getAttribute('title'),
    )
    await p.screenshot({ path: '/tmp/concert-' + m + '.png' })
  }
  await p
    .frameLocator('iframe')
    .getByRole('button', { name: /播放|play/i })
    .first()
    .click({ timeout: 10000 })
  await p.mouse.move(820, 755)
  await save('playing', 4700)
  await p.click('#login')
  await save('join')
  await p.fill('#nickname', '林檎')
  await p.click('input[value="#ff79ad"]')
  await p.click('#joinform button')
  await save('cheer', 750)
  await p.click('#view')
  await p.locator('.choice').nth(2).click()
  await save('side', 1600)
  await p.click('#songs')
  await p.locator('.choice').filter({ hasText: 'IRIS OUT' }).click()
  await save('iris', 4700)
  await p.click('#view')
  await p.locator('.choice').nth(1).click()
  await save('front', 2700)
  await p.click('#view')
  await p.locator('.choice').last().click()
  await save('upper', 1750)
  await p.click('#songs')
  await p.locator('.choice').filter({ hasText: 'Princess Viral' }).click()
  await save('princess', 4700)
} finally {
  await browser.close()
}
