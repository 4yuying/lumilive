import { chromium } from 'playwright'
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--mute-audio', '--enable-unsafe-swiftshader'],
})
try {
  const [width, height] = process.argv.slice(2, 4).map(Number)
  const page = await browser.newPage({ viewport: { width: width || 1440, height: height || 900 } })
  page.on('console', (msg) => {
    if (msg.type() !== 'debug') console.log(msg.type(), msg.text().slice(0, 240))
  })
  page.on('pageerror', (error) => console.error('PAGE ERROR', error))
  await page.goto('http://localhost:5197/', { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(4050)
  console.log(page.frames().map((f) => f.url().slice(0, 160)))
  await page.screenshot({ path: '/tmp/venue' + (width || 1440) + '.png' })
} finally {
  await browser.close()
}
