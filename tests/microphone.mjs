import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

// Web Audio integration check with a synthetic kick. No hardware is requested.
const server = await createServer({ server: { host: 'localhost', port: 0, open: false } })
await server.listen()
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--mute-audio', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 730, height: 545 } })
  await page.route(/https:\/\/www\.youtube\.com\//, (route) => route.abort())
  await page.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const synth = new AudioContext()
        await synth.resume()
        const stream = synth.createMediaStreamDestination()
        const frequency = synth.createOscillator()
        const volume = synth.createGain()
        frequency.frequency.value = 105
        frequency.connect(volume)
        volume.connect(stream)
        volume.gain.value = 0
        for (let i = 0; i < 36; i++) {
          const t = synth.currentTime + 0.25 + i * 0.5
          volume.gain.setValueAtTime(0.8, t)
          volume.gain.exponentialRampToValueAtTime(0.00001, t + 0.19)
        }
        frequency.start()
        window.inputTrack = stream.stream.getAudioTracks()[0]
        return stream.stream
      },
    })
  })
  await page.goto('http://localhost:' + server.httpServer.address().port + '/#qKUB-P6qfAU')
  // Observe the same beat and bass uniforms that drive the 3D crowd.
  // Tests only. No audio or control hooks are exposed on the live site.
  await page.evaluate(async () => {
    const { ShowLights } = await import('/src/cues.ts')
    const update = ShowLights.prototype.update
    window.samples = []
    ShowLights.prototype.update = function (...args) {
      update.apply(this, args)
      const { rhythm, quiet } = args[4]
      if (rhythm.fraction === null) return
      const error = this.cue.y * (quiet ? 2 : 1) - rhythm.fraction
      window.samples.push({
        time: performance.now(),
        error: Math.abs(error - Math.round(error)),
        strength: this.sync.y,
        phase: this.cue.y,
      })
    }
  })
  await page.click('#follow')
  assert.equal(await page.evaluate(() => !!window.inputTrack), false)
  await page.click('#mic')
  await page.waitForFunction(() => document.querySelector('#mode')?.textContent === '跟拍中', null, {
    timeout: 15000,
  })
  const tempo = parseInt(await page.textContent('#tempo'))
  console.log('Detected BPM', tempo)
  assert.ok(Math.abs(tempo - 120) <= 2)
  assert.ok(await page.locator('#follow.listening.locked').count())
  assert.equal(await page.textContent('#follow span'), tempo + ' BPM')
  const meter = page.locator('#beat-meter')
  assert.ok(await meter.isVisible())
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#beat-meter').style.getPropertyValue('--accent')) > 0.16,
  )
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#beat-meter').style.getPropertyValue('--accent')) < 0.12,
  )
  await page.click('#close')
  await page.waitForFunction(
    () => parseFloat(document.querySelector('#follow').style.getPropertyValue('--kick')) > 0.16,
    null,
    { timeout: 5000 },
  )
  await page.waitForFunction(
    () => window.samples.length > 10 && window.samples.at(-1).time - window.samples[0].time > 2400,
    null,
    { timeout: 8000 },
  )
  const moving = await page.evaluate(() =>
    window.samples.filter((s) => s.time - window.samples[0].time > 1250),
  )
  const meanError = moving.reduce((sum, sample) => sum + sample.error, 0) / moving.length
  console.log('Mean beat error', meanError.toFixed(3), 'beats')
  assert.ok(meanError < 0.1, 'the rendered crowd tracks the audio after the panel closes')
  assert.ok(Math.max(...moving.map((s) => s.strength)) > 0.15, 'kicks lift the penlights')
  assert.ok(
    moving.every((s, i) => !i || s.phase > moving[i - 1].phase),
    'the swing clock never reverses',
  )
  await page.click('#settings')
  await page.selectOption('#language', 'en')
  assert.ok(await page.isChecked('#mic'))
  await page.click('#mic')
  assert.equal(await page.evaluate(() => window.inputTrack.readyState), 'ended')
  assert.ok(await meter.isHidden())
  assert.equal(await page.locator('#follow.listening').count(), 0)
  assert.equal(await page.locator('#follow').evaluate((b) => b.style.getPropertyValue('--kick')), '')
  assert.equal(await page.textContent('#follow span'), 'Beat')
  assert.equal(await page.textContent('#tempo'), '171 BPM')
  await page.reload()
  assert.equal(await page.getAttribute('html', 'lang'), 'en')
  await page.click('#settings')
  assert.equal(await page.isChecked('#mic'), false)
  console.log('Audio input, permission release, language persistence and preset restored.')
} finally {
  await browser.close()
  await server.close()
}
