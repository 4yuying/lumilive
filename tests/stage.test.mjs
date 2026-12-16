import assert from 'node:assert/strict'
import test from 'node:test'
import { ShowLights, detectedWash, rigColor } from '../src/cues.ts'
import { chapterAt, chaptersFor, weekendId, weekendTenId } from '../src/setlist.ts'
import { houseBeams } from '../src/house-beams.ts'
import { blueEnd, houseColor, stickColors, violetEnd } from '../src/penlight-colors.ts'

const settings = { quiet: true, reduced: false, blend: true, level: 1, parallax: true }

test('Weekend 10 uses independent, chapter-relative cues unless the viewer chooses another source', () => {
  const lights = new ShowLights()
  const song = { show: 'red' }
  const ten = chaptersFor(weekendTenId)
  assert.deepEqual(
    ten.map((track) => track.start),
    [0, 195, 469, 725, 904],
  )
  function sample(seconds, options = {}) {
    const chapter = chapterAt(weekendTenId, seconds)
    const player = { song, chapter, lightingTime: seconds - chapter.start }
    lights.update(player, 0, 1 / 30, true, { ...settings, reduced: true, ...options })
    return lights.spill
  }
  const starts = ten.map((track, index) => {
    assert.ok(track.bpm > 0)
    if (index) assert.equal(chapterAt(weekendTenId, track.start - 0.01), ten[index - 1])
    const opening = sample(track.start)
    assert.ok(lights.grade.equals(rigColor(track.program, 0)))
    assert.notEqual(sample(track.start + 75), opening)
    const reprise = chaptersFor(weekendId).find(({ title }) => title === track.title)
    if (reprise) assert.notEqual(track.program, reprise.program)
    return opening
  })
  assert.equal(new Set(starts).size, 5)
  assert.equal(sample(195), starts[1])
  const screenLight = detectedWash({ r: 0.2, g: 1, b: 0.4, strength: 1 })
  assert.equal(sample(469, { screenLight }), screenLight.spill)
  sample(904, { screenLight, mood: 'gold' })
  assert.ok(!lights.sensing && lights.grade.equals(rigColor('red', 0, 'gold')))
})

test('a queue colour stays fixed when the stage follows the screen or a manual mood', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio', theme: 'rose', sticks: '#73f7ce' }, lightingTime: 0 }
  const screenLight = detectedWash({ r: 1, g: 0.08, b: 0.03, strength: 1 })
  const step = (options = {}) =>
    lights.update(player, 0, 1 / 30, true, { ...settings, screenLight, ...options })
  step()
  const expected = [0x73 / 255, 0xf7 / 255, 0xce / 255, 1]
  assert.deepEqual(lights.sticks.toArray(), expected)
  assert.ok(lights.sensing && lights.grade.equals(screenLight.grade))
  step({ mood: 'gold', reduced: true })
  assert.deepEqual(lights.sticks.toArray(), expected)
  assert.ok(!lights.sensing && lights.grade.equals(rigColor('studio', 0, 'gold')))
  player.song = { show: 'blue', sticks: stickColors.藍紫 }
  step()
  assert.equal(lights.sticks.w, 2)
  player.song = { show: 'blue' }
  step()
  assert.equal(lights.sticks.w, 0)
  assert.equal(lights.stickColor, undefined)
})

test('applause bridges a slow load and fades just once when the next song starts', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red' }, lightingTime: 10 }
  const step = (playing, reduced = false) =>
    lights.update(player, 1, 1 / 30, playing, { ...settings, reduced })
  step(true)
  lights.applaud()
  player.song = { show: 'blue' }
  for (let i = 0; i < 180; i++) step(false)
  assert.ok(lights.applause > 0.99)
  for (let i = 0; i < 43; i++) step(true)
  const duringFade = lights.applause
  assert.ok(duringFade > 0 && duringFade < 0.9)
  step(false)
  assert.ok(lights.applause < duringFade)
  for (let i = 0; i < 60; i++) step(true)
  assert.equal(lights.applause, 0)
  lights.applaud()
  step(false, true)
  assert.equal(lights.applause, 0)
})

test('a quiet room sways at half tempo and transitions without a phase jump', () => {
  const player = { song: { show: 'studio' }, lightingTime: 12 }
  const lights = new ShowLights()
  for (let i = 0; i <= 300; i++) lights.update(player, i / 30, 1 / 60, true, settings)
  assert.equal(lights.cue.y, 5)
  assert.ok(lights.cue.w > 0 && lights.cue.w < 1)
  assert.ok(Math.abs(lights.lean) < 0.03 && Math.abs(lights.lift) < 0.012)
  player.lightingTime = 3600
  let phase = lights.cue.y
  for (let i = 301; i <= 450; i++) {
    lights.update(player, i / 30, 1 / 60, true, { ...settings, quiet: false })
    assert.ok(lights.cue.y > phase && lights.cue.y - phase <= 1 / 30 + 1e-6)
    phase = lights.cue.y
  }
  assert.ok(lights.cue.w > 0.99)
  assert.ok(lights.cue.y > 9.5)
})

test('stars appear only on request and clear on a song change or reduced motion', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'blue' }, lightingTime: 20 }
  const frame = (opts = {}) => lights.update(player, 2, 0.05, true, { ...settings, ...opts })
  frame()
  lights.react('wave')
  frame()
  assert.equal(lights.burstAge, Infinity)
  lights.react('star')
  frame()
  assert.ok(lights.burstAge > 0 && lights.burstAge < 1)
  player.song = { show: 'red' }
  frame({ parallax: false })
  assert.equal(lights.burstAge, Infinity)
  assert.equal(lights.lean, 0)
  assert.equal(lights.lift, 0)
  assert.ok(lights.grade.equals(rigColor('red', 20)))
  lights.react('star')
  frame({ reduced: true, level: 0 })
  assert.equal(lights.burstAge, Infinity)
  assert.deepEqual(lights.cue.toArray(), [0, 0, 0, 0])
  assert.equal(lights.lean, 0)
  assert.equal(lights.lift, 0)
})

test('wave, heart and clap have distinct envelopes and stop on reduced motion or a new song', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio' }, lightingTime: 12 }
  const step = (opts = {}) => lights.update(player, 2, 1 / 60, true, { ...settings, ...opts })
  step()
  lights.react('wave')
  step()
  assert.ok(lights.reactions.x > 0 && lights.reactions.x < 0.1)
  lights.react('heart')
  lights.react('clap')
  step()
  assert.ok(lights.reactions.y > 0.9 && lights.reactions.z > 0.9)
  for (let i = 0; i < 20; i++) step()
  assert.ok(lights.reactions.y > 0.5 && lights.reactions.z === 0)
  step({ reduced: true })
  assert.deepEqual(lights.reactions.toArray(), [3, 0, 0])
  lights.react('heart')
  player.song = { show: 'blue' }
  step()
  assert.deepEqual(lights.reactions.toArray(), [3, 0, 0])
})

test('hand claps make contact, repeat while raised, and finish even with the song paused', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 24, 0.12]) {
    const lights = new ShowLights()
    const player = { song: { show: 'blue' }, lightingTime: 12 }
    const frame = (reduced = false) => lights.update(player, 0, dt, false, { ...settings, reduced })
    frame()
    for (let beat = 0; beat < 3; beat++) {
      lights.react('clap')
      let contact = 0
      for (let elapsed = 0; elapsed < 0.44; elapsed += dt) {
        frame()
        contact = Math.max(contact, lights.handClap.y)
      }
      assert.ok(contact > 0.9)
      assert.ok(lights.handClap.x > 0.9 && lights.handClap.y < 0.1)
      assert.equal(lights.applause, 0)
    }
    for (let elapsed = 0; elapsed < 1; elapsed += dt) frame()
    assert.deepEqual(lights.handClap.toArray(), [0, 0])
    lights.react('clap')
    frame()
    frame(true)
    assert.deepEqual(lights.handClap.toArray(), [0, 0])
  }
})

test('a flurry of taps still lets the audience open its hands between claps', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio' }, lightingTime: 12 }
  const frame = () => lights.update(player, 0, 1 / 60, true, settings)
  frame()
  let closed = false, cycles = 0
  for (let i = 0; i < 120; i++) {
    if (i % 6 === 0) lights.react('clap')
    frame()
    if (lights.handClap.y > 0.9) closed = true
    if (closed && lights.handClap.y < 0.2) {
      closed = false
      cycles++
    }
  }
  assert.ok(cycles >= 3)
})

test('both levels of the audience share the blue and violet penlight palette', () => {
  const colors = new Set(Array.from({ length: 256 }, (_, i) => houseColor(i / 256)))
  for (const value of [blueEnd, stickColors.藍紫, violetEnd]) assert.ok(colors.has(value))
  for (const color of colors) assert.match(color, /^#[\da-f]{6}$/)
})

test('a measured beat pulls the arm into time at full or half tempo without snapping', () => {
  const player = { song: { show: 'studio' }, lightingTime: 32 }
  for (const quiet of [true, false]) {
    const lights = new ShowLights()
    const rhythm = { fraction: null, accent: 0 }
    const options = { ...settings, quiet, rhythm }
    for (let i = 0; i <= 300; i++) {
      const beat = i / 30
      if (i >= 120) rhythm.fraction = beat - 0.37 - Math.round(beat - 0.37)
      const previous = lights.cue.y
      lights.update(player, beat, 1 / 60, true, options)
      if (i > 0) assert.ok(lights.cue.y > previous && lights.cue.y - previous <= 1.25 / 30 + 1e-6)
      if (i > 220) {
        const error = lights.cue.y * (quiet ? 2 : 1) - rhythm.fraction
        assert.ok(Math.abs(error - Math.round(error)) < 0.01)
      }
    }
    rhythm.accent = 1
    lights.update(player, 10.04, 0.02, true, options)
    assert.ok(lights.sync.x > 0.99 && lights.sync.y > 0.4)
    lights.update(player, 10.08, 0.02, true, { ...options, reduced: true })
    assert.deepEqual(lights.sync.toArray(), [0, 0])
  }
})

test('the lighting grade follows song time and holds during pause with independent manual overrides', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red' }, lightingTime: 12 }
  const step = (opts = {}) => lights.update(player, 2, 0.05, false, { ...settings, ...opts })
  step()
  assert.ok(lights.grade.equals(rigColor('red', 12)))
  const paused = lights.grade.clone()
  step()
  assert.ok(lights.grade.equals(paused))
  player.lightingTime = 51
  step()
  assert.ok(!lights.grade.equals(paused) && !lights.grade.equals(rigColor('red', 51)))
  step({ mood: 'gold', reduced: true })
  assert.ok(lights.grade.equals(rigColor('studio', null, 'gold')))
  step({ mood: 'gold', blend: false, reduced: true })
  assert.ok(lights.grade.equals(rigColor('studio', null)))
  assert.ok(!rigColor('blue', 8).equals(rigColor('blue', 21)))
})

test('wing lights sweep past the first-person seat and switch off with motion or beam controls', () => {
  const lights = new ShowLights()
  const house = houseBeams(lights)
  const { source, aimAt, power } = house.uniforms
  for (const studio of [false, true]) {
    let nearest = Infinity
    let farthest = 0
    for (let frame = 0; frame < 360; frame++) {
      lights.cue.set(frame / 30, frame / 15, 0.2, 1)
      house.update(studio, false, 1)
      const lamp = source.value[0]
      const axis = aimAt.value[0]
      assert.ok(lamp.x < 0 && axis.z > 0 && power.value[0] > 0)
      const atSeat = lamp.clone().addScaledVector(axis, (15 - lamp.z) / axis.z)
      const miss = Math.hypot(atSeat.x, atSeat.y + 0.3)
      nearest = Math.min(nearest, miss)
      farthest = Math.max(farthest, miss)
    }
    assert.ok(nearest < 1.8 && farthest > 4)
    house.update(studio, true, 1)
    assert.ok(!house.mesh.visible && power.value.every((v) => v === 0))
    lights.cue.w = 0
    house.update(studio, false, 1)
    assert.ok(!house.mesh.visible && power.value.every((v) => v === 0))
  }
})

test('smoothing keeps simultaneous light colours distinct and manual cues immediately take over', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio', theme: 'rose', sticks: '#33ee21' }, lightingTime: 123 }
  const left = { r: 0.8, g: 0, b: 1, strength: 1 }
  const right = { r: 0, g: 1, b: 0.8, strength: 1 }
  const above = { r: 1, g: 0.2, b: 0.3, strength: 1 }
  const below = { r: 0.1, g: 0.3, b: 1, strength: 1 }
  const input = detectedWash({ ...below, zones: [left, right, above, below] })
  lights.update(player, 0, 1 / 60, true, { ...settings, screenLight: input })
  assert.deepEqual(
    lights.zones.map((x) => x.toArray()),
    input.zones.map((x) => x.toArray()),
  )
  const starting = lights.zones[1].y
  const reverse = detectedWash({ ...left, zones: [right, left, below, above] })
  lights.update(player, 1, 1 / 60, true, { ...settings, reduced: false, screenLight: reverse })
  assert.ok(lights.zones[1].y < starting && lights.zones[1].y > reverse.zones[1].y)
  assert.equal(lights.stickColor, '#33ee21')
  lights.update(player, 2, 1 / 60, true, { ...settings, screenLight: input, mood: 'ice' })
  assert.ok(lights.zones.every((x) => x.w === 0))
})
