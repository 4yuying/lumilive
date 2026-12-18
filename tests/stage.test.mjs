import assert from 'node:assert/strict'
import test from 'node:test'
import { ShowLights, detectedWash, encoreAt, rigColor } from '../src/cues.ts'
import { chapterAt, chaptersFor, weekendId, weekendTenId } from '../src/setlist.ts'
import { houseBeams } from '../src/house-beams.ts'
import { stageApron } from '../src/apron.ts'
import { createFrontBeams } from '../src/front-beams.ts'
import { Vector2, Vector3 } from 'three'
import { blueEnd, houseColor, stickColors, violetEnd } from '../src/penlight-colors.ts'
import { detectProfile, heardTempo, resolveProfile } from '../src/show-profile.ts'

const settings = { quiet: true, reduced: false, blend: true, level: 1, parallax: true }

test('the extended apron keeps its centre, deck height and LED spacing at the screen', () => {
  const lights = new ShowLights()
  const { mesh } = stageApron(lights.cue, houseBeams(lights).uniforms)
  const { position, uv } = mesh.geometry.attributes
  const last = mesh.geometry.parameters.widthSegments
  const centre = last / 2
  assert.ok(position.getX(0) < -30 && position.getX(last) > 30)
  for (const x of [-8, 0, 8]) {
    const i = centre + x * 4
    assert.equal(position.getX(i), x)
    assert.equal(uv.getX(i), x)
    assert.ok(Math.abs(position.getY(i)) < 0.02)
    assert.equal(uv.getX(i + 1) - uv.getX(i), 0.25)
  }
})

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

test('the penlight wave waits for play and changes entry, chapter and replay without restarting on pause', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio', sticks: stickColors.薄荷綠 }, selection: 1, lightingTime: 3 }
  const step = (playing = true, options = {}) =>
    lights.update(player, 0, 0.1, playing, { ...settings, ...options })
  step(false)
  assert.equal(lights.waveProgress.value, 0)
  assert.equal(lights.previousSticks.w, 0)
  step()
  assert.ok(lights.waveProgress.value > 0 && lights.waveProgress.value < 1)
  const mint = lights.sticks.clone()
  for (let i = 0; i < 26; i++) step()
  lights.palette.choose(stickColors.櫻花粉)
  player.song = { ...player.song, name: 'New title' }
  step(false)
  step(true, { mood: 'gold' })
  assert.equal(lights.palette.color, stickColors.櫻花粉)
  assert.equal(lights.waveProgress.value, 1)
  player.chapter = { start: 30 }
  step()
  assert.equal(lights.palette.manual, undefined)
  assert.equal(lights.palette.color, stickColors.薄荷綠)
  assert.ok(lights.waveProgress.value < 1)
  lights.palette.choose(stickColors.月白)
  player.song = { ...player.song, sticks: '#33ee21' }
  step()
  assert.ok(lights.previousSticks.equals(mint))
  assert.equal(lights.palette.color, '#33ee21')
  lights.palette.choose(stickColors.琥珀黃)
  player.selection++
  step(true, { reduced: true })
  assert.equal(lights.palette.color, '#33ee21')
  assert.equal(lights.waveProgress.value, 1)
  player.song = { show: 'studio' }
  step(true, { colorWave: false })
  assert.equal(lights.sticks.w, 0)
  assert.equal(lights.waveProgress.value, 1)
  assert.equal(lights.palette.color, stickColors.藍紫)
})

test('sliding changes every row immediately, cancels back to the running wave and commits only on release', () => {
  const lights = new ShowLights()
  const { palette } = lights
  const player = { song: { show: 'studio', sticks: stickColors.薄荷綠 }, selection: 1, lightingTime: 3 }
  const step = () => lights.update(player, 0, 0.1, true, settings)
  step()
  const mint = lights.sticks.clone()
  const before = lights.waveProgress.value
  palette.choose(stickColors.月白)
  const published = []
  palette.onChange = (color, preview) => { if (!preview) published.push(color) }
  palette.previewAll(stickColors.櫻花粉)
  step()
  assert.equal(palette.color, stickColors.櫻花粉)
  assert.deepEqual(lights.sticks.toArray(), [1, 121 / 255, 173 / 255, 1])
  assert.equal(lights.waveProgress.value, 1)
  palette.finishPreview(false)
  assert.ok(lights.sticks.equals(mint))
  assert.equal(palette.color, stickColors.月白)
  assert.ok(lights.waveProgress.value > before && lights.waveProgress.value < 1)
  assert.deepEqual(published, [])

  palette.previewAll(stickColors.冰藍)
  palette.previewAll(stickColors.琥珀黃)
  palette.finishPreview(true)
  step()
  assert.deepEqual(published, [stickColors.琥珀黃])
  const amber = lights.sticks.clone()
  assert.deepEqual(amber.toArray(), [1, 200 / 255, 103 / 255, 1])
  assert.equal(lights.waveProgress.value, 1)
  palette.choose(stickColors.月白)
  assert.ok(lights.sticks.equals(amber))
  palette.choose()
  assert.equal(palette.color, stickColors.琥珀黃)
  player.selection++
  step()
  assert.equal(palette.manual, undefined)
  assert.ok(lights.previousSticks.equals(amber))
  assert.ok(lights.sticks.equals(mint))
  assert.ok(lights.waveProgress.value < 1)

  palette.previewAll(stickColors.月白)
  player.chapter = { start: 30 }
  step()
  palette.finishPreview(true)
  assert.equal(palette.manual, undefined, 'a late release cannot overwrite a new chapter')
  assert.equal(palette.color, stickColors.薄荷綠)
})

test('manual colour expires at a real cue, not a frame of the fade or an identical light sample', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red' }, chapter: chapterAt(weekendTenId, 0), lightingTime: 0 }
  const step = (options = {}) => lights.update(player, 0, 0.04, true, { ...settings, ...options })
  step()
  lights.palette.choose(stickColors.月白)
  player.lightingTime = 10
  step()
  assert.equal(lights.palette.manual, undefined)
  lights.palette.choose(stickColors.櫻花粉)
  for (let i = 0; i < 12; i++) step()
  assert.equal(lights.palette.manual, stickColors.櫻花粉)
  const wash = (r) => detectedWash({ r, g: 1, b: 0.2, strength: 1 })
  step({ screenLight: wash(0.1) })
  assert.equal(lights.palette.manual, undefined)
  lights.palette.choose(stickColors.薄荷綠, 'all')
  step({ screenLight: wash(0.1) })
  assert.equal(lights.palette.manual, stickColors.薄荷綠)
  assert.equal(lights.sticks.w, 1)
  step({ screenLight: wash(0.9) })
  assert.equal(lights.palette.manual, undefined)
  assert.equal(lights.sticks.w, 0)
  assert.ok(Object.values(stickColors).includes(lights.palette.color))
})

test('encore claps have a shared clock, a smooth return to light and an immediate stop', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'blue' }, lightingTime: 20 }
  const step = (time, options = {}) => {
    const encore = encoreAt(time, options.reduced)
    lights.update(player, 0, 1 / 60, false, { ...settings, encore, ...options })
    return lights.cue.w
  }
  lights.finishSong()
  for (let beat = 0; beat < 16; beat++) {
    step((beat + 0.5) * 0.75)
    assert.equal(lights.applause, 0)
    assert.deepEqual(lights.handClap.toArray(), [1, 1])
    step((beat + 1) * 0.75)
    assert.equal(lights.handClap.y, 0)
  }
  assert.equal(lights.heat, 0)
  assert.ok(step(11) < step(13) && step(13) < step(14))
  assert.equal(step(14, { level: 0 }), 0)
  assert.equal(encoreAt(17, false), undefined)
  step(3)
  step(17)
  assert.equal(lights.handClap.lengthSq(), 0)
  assert.deepEqual(encoreAt(1, true), encoreAt(2, true))
  step(3, { reduced: true })
  assert.equal(lights.handClap.lengthSq(), 0)
})

test('applause follows the last seconds and never carries into the next song', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red', start: 0 }, upperBound: 100, position: 0, lightingTime: 10 }
  const step = (position, playing = true, options = {}) => {
    player.position = position
    lights.update(player, 1, 1 / 30, playing, { ...settings, ...options })
    return lights.applause
  }
  assert.equal(step(0), 0)
  assert.equal(step(95), 0)
  assert.equal(step(98), 1)
  assert.equal(step(98, false), 0)
  assert.equal(step(98, true, { reduced: true }), 0)
  assert.equal(step(98, true, { finale: false }), 0)
  assert.equal(step(99), 1)
  lights.finishSong()
  assert.equal(lights.confettiAge, 0)
  assert.equal(lights.applause, 0)
  player.song = { show: 'blue', start: 95 }
  assert.equal(step(95), 0)
  assert.equal(step(97), 0)
  assert.equal(step(99.5), 1)
  assert.equal(step(95), 0)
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

test('each video and chapter picks the effects that suit it, and the viewer can override them', () => {
  const ten = chaptersFor(weekendTenId)
  assert.deepEqual(
    ten.map((chapter) => detectProfile({ show: 'red' }, chapter)),
    ['arena', 'ballad', 'arena', 'arena', 'anthem'],
  )
  const mc = chaptersFor(weekendId).find(({ title }) => title === 'MC')
  assert.equal(detectProfile({ show: 'blue' }, mc), 'talk')
  assert.equal(detectProfile({ show: 'studio' }, { title: 'オープニングトーク', bpm: 120 }), 'talk')
  assert.equal(detectProfile({ show: 'studio' }, { title: '雑談', bpm: 120 }), 'talk')
  assert.equal(detectProfile({ show: 'blue' }, { title: '星空 (Acoustic ver.)', bpm: 128 }), 'ballad')
  assert.equal(detectProfile({ show: 'studio' }, { title: 'フォニイ（アカペラ）', bpm: 120 }), 'ballad')
  assert.equal(detectProfile({ show: 'studio' }, { title: '待機', bpm: 84 }), 'talk')
  assert.equal(detectProfile({ show: 'studio' }, { title: '元気に挨拶', bpm: 120 }), 'talk')
  for (const title of ['MC', 'MC2', '1. MC', '【MC】', 'Opening Talk', 'free talk', 'Ending'])
    assert.equal(detectProfile({ show: 'studio' }, { title, bpm: 120 }), 'talk', title)
  for (const title of ['Talk Me Down', 'Opening Night', 'Ending Theory', 'MCMXC'])
    assert.equal(detectProfile({ show: 'studio' }, { title, bpm: 120 }), 'stream', title)
  assert.equal(detectProfile({ show: 'studio', bpm: 171 }), 'arena')
  assert.equal(detectProfile({ show: 'studio', bpm: 120 }), 'stream')
  const talk = resolveProfile({ show: 'blue' }, mc)
  assert.deepEqual([talk.pyro, talk.lasers], [0, 0])
  assert.ok(talk.confetti > 0 && talk.reveal < 0.5)
  // Hours of unlabelled karaoke keep the jets for the finale.
  assert.ok(resolveProfile({ show: 'studio', bpm: 120, duration: 3 * 3600 }).pyro <= 0.25)
  // Haze stays thinner over the pastel studio sets.
  assert.ok(resolveProfile({ show: 'studio', theme: 'lilac' }).haze < resolveProfile({ show: 'red' }).haze)
  const off = resolveProfile({ show: 'red', bpm: 165 }, undefined, 'off')
  assert.deepEqual([off.pyro, off.lasers, off.confetti, off.blinders, off.reveal], [0, 0, 0, 0, 0])
  assert.ok(off.haze > 0)
  assert.equal(resolveProfile({ show: 'red', bpm: 165 }, undefined, 'soft').pyro, 0)
  assert.equal(resolveProfile({ show: 'blue' }, mc, 'full').pyro, 1)
})

test('a tempo the viewer measured replaces the preset, allowing for half or double time', () => {
  assert.equal(heardTempo(120, null), 120)
  assert.equal(heardTempo(120, 172), 172)
  assert.equal(heardTempo(135, 140), 140)
  // Tapping every other beat of a known song still finds its tempo.
  assert.equal(heardTempo(165, 82), 164)
  assert.equal(heardTempo(92, 184), 92)
  assert.equal(detectProfile({ show: 'studio', bpm: 120 }, undefined, 172), 'arena')
  const hype = chaptersFor(weekendId).find(({ title }) => title === 'HYPE SEEKER')
  assert.equal(detectProfile({ show: 'red' }, hype, 82), 'anthem')
  // A slow tap on a song with only the house tempo may be every other beat of
  // a fast song, so it keeps the preset. A song known to be slow stays a ballad.
  assert.equal(heardTempo(120, 86), 120)
  assert.equal(detectProfile({ show: 'studio', bpm: 120 }, undefined, 86), 'stream')
  assert.equal(detectProfile({ show: 'studio' }, { title: 'ドラマツルギー', bpm: 120 }, 88), 'stream')
  const ultima = chaptersFor(weekendTenId).find(({ title }) => title === 'アルテマ')
  assert.equal(detectProfile({ show: 'red' }, ultima, 184), 'ballad')
  assert.equal(detectProfile({ show: 'red' }, ultima, 88), 'ballad')
  // Titles still decide talk and ballads.
  const mc = chaptersFor(weekendId).find(({ title }) => title === 'MC')
  assert.equal(detectProfile({ show: 'blue' }, mc, 172), 'talk')
  assert.equal(detectProfile({ show: 'studio' }, { title: 'フォニイ（アカペラ）', bpm: 120 }, 172), 'ballad')
  // A measured song in a long unlabelled stream gets its jets back.
  const long = { show: 'studio', bpm: 120, duration: 3 * 3600 }
  assert.ok(resolveProfile(long, undefined, 'auto', 172).pyro > 0.5)
})

test('a measured tempo fades the effects over and ignores small revisions', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'studio', bpm: 120 }, lightingTime: 12 }
  const rhythm = { fraction: null, accent: 0, measured: null }
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) lights.update(player, 0, 1 / 60, true, { ...settings, rhythm })
  }
  run(1)
  assert.equal(lights.profile.name, 'stream')
  assert.equal(lights.measuredTempo, null)
  const before = lights.profile.lasers
  rhythm.measured = 172
  run(1 / 60)
  assert.equal(lights.profile.name, 'arena')
  assert.equal(lights.measuredTempo, 172)
  assert.ok(lights.profile.lasers > before && lights.profile.lasers < 0.5, 'the lasers fade in')
  run(5)
  assert.equal(lights.profile.lasers, 0.75)
  rhythm.measured = 152
  run(1)
  assert.equal(lights.profile.name, 'arena')
  // Revisions within 4 BPM keep the effects, even across a threshold.
  rhythm.measured = 149
  run(1)
  assert.equal(lights.profile.name, 'arena')
  rhythm.measured = 146
  run(1)
  assert.equal(lights.profile.name, 'stream')
  rhythm.measured = null
  run(1)
  assert.equal(lights.measuredTempo, null)
  // A new song starts on its own effects at once.
  rhythm.measured = 172
  player.song = { show: 'red', bpm: 130 }
  run(1 / 60)
  assert.equal(lights.profile.name, 'anthem')
  assert.equal(lights.profile.lasers, 1)
})

test('the house lights rise in a pause and each new chapter enters through a blackout', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red', bpm: 130 }, chapter: undefined, lightingTime: 0 }
  let darkest = Infinity
  const run = (seconds, playing) => {
    darkest = Infinity
    for (let t = 0; t < seconds; t += 1 / 60) {
      lights.update(player, 0, 1 / 60, playing, { ...settings, quiet: false })
      darkest = Math.min(darkest, lights.cue.w)
    }
  }
  assert.equal(lights.house, 1)
  run(3, true)
  assert.ok(darkest > 0.5, 'the first song fades in from the house lights')
  assert.ok(lights.house < 0.01 && Math.abs(lights.cue.w - 1) < 0.01)
  // A short buffer is not a pause.
  run(0.8, false)
  assert.ok(lights.house < 0.01)
  run(4, false)
  assert.ok(lights.house > 0.95 && lights.cue.w < 0.6)
  // Resuming fades the house out without another blackout.
  run(3, true)
  assert.ok(darkest > 0.5 && lights.house < 0.01)
  player.chapter = { start: 590, title: 'HYPE SEEKER', bpm: 165 }
  run(3, true)
  assert.ok(darkest < 0.2, 'the next chapter has its own entrance')
  assert.equal(lights.profile.name, 'anthem')
  assert.ok(lights.sparkAge > 0 && lights.sparkAge < 3, 'the jets fire with the entrance')
})

test('the next video loads in a dimmed room and fades up without dropping to black', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red', bpm: 130 }, chapter: undefined, lightingTime: 0 }
  let darkest = Infinity
  let steepest = 0
  const run = (seconds, playing) => {
    darkest = Infinity
    steepest = 0
    let previous = lights.cue.w
    for (let t = 0; t < seconds; t += 1 / 60) {
      lights.update(player, 0, 1 / 60, playing, { ...settings, quiet: false })
      darkest = Math.min(darkest, lights.cue.w)
      steepest = Math.max(steepest, previous - lights.cue.w)
      previous = lights.cue.w
    }
  }
  run(4, true)
  // The video ends and the next one takes two seconds to start.
  player.song = { show: 'blue', bpm: 150 }
  run(2, false)
  assert.ok(lights.house < 0.01, 'no house lights between two videos')
  assert.ok(darkest > 0.3 && darkest < 0.5, `dimmed to ${darkest}`)
  assert.ok(steepest < 0.03, 'the stage dims gradually')
  run(3, true)
  assert.ok(steepest < 0.03 && Math.abs(lights.cue.w - 1) < 0.02, 'and fades up without a blackout')
  // A next video that never starts counts as a pause.
  player.song = { show: 'red', bpm: 130 }
  run(8, false)
  assert.ok(lights.house > 0.9)
})

test('cheers from the whole room fill the heat, and a full room fires one finale per half minute', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red', bpm: 130 }, lightingTime: 0 }
  const step = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) lights.update(player, 0, 1 / 60, true, settings)
  }
  step(3)
  lights.react('wave')
  lights.react('wave')
  // A second tap in the same instant counts for less.
  assert.ok(Math.abs(lights.heat - 0.112) < 1e-9)
  // One viewer holding the wave renews it about once a second.
  let seconds = 0
  while (!lights.climaxes && seconds < 90) {
    lights.react('wave')
    step(1)
    seconds += 1
  }
  assert.equal(lights.climaxes, 1)
  assert.ok(seconds > 25 && seconds < 60, 'one viewer needs sustained cheering: ' + seconds)
  // A full room gets there much sooner.
  lights.heat = 0
  step(46)
  seconds = 0
  while (lights.climaxes < 2 && seconds < 20) {
    lights.react('star')
    step(0.25)
    seconds += 0.25
  }
  assert.equal(lights.climaxes, 2)
  assert.ok(seconds < 10, 'a cheering crowd reaches the finale: ' + seconds)
  assert.ok(lights.confettiAge < 0.6 && lights.sparkAge < 0.6 && lights.lasers > 0.5)
  for (let i = 0; i < 40; i++) {
    lights.react('star')
    step(0.5)
    assert.ok(lights.heat <= 0.9)
  }
  assert.equal(lights.climaxes, 2, 'one finale per cooldown')
  for (let i = 0; i < 80 && lights.climaxes < 3; i++) {
    lights.react('star')
    step(0.5)
  }
  assert.equal(lights.climaxes, 3)
  // Spoken segments get tape but no jets.
  player.chapter = { start: 0, title: 'MC', bpm: 84, program: 'talk' }
  step(46)
  lights.sparkAge = Infinity
  for (let i = 0; i < 80 && lights.climaxes < 4; i++) {
    lights.react('star')
    step(0.5)
  }
  assert.equal(lights.climaxes, 4)
  assert.ok(lights.confettiAge < 1 && lights.sparkAge === Infinity && lights.lasers < 0.01)
})

test('bright cues answer with single soft flashes, never more than three a second', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'blue', bpm: 130 }, lightingTime: 0 }
  const dark = detectedWash({ r: 0.1, g: 0.1, b: 0.3, strength: 0.2 })
  const bright = detectedWash({ r: 1, g: 1, b: 1, strength: 1 })
  const levels = []
  for (let i = 0; i < 60 * 8; i++) {
    // A shared tab that strobes every 100 ms.
    const screenLight = Math.floor(i / 6) % 2 ? bright : dark
    lights.update(player, 0, 1 / 60, true, { ...settings, screenLight })
    levels.push(lights.blinder)
  }
  const starts = []
  for (let i = 2; i < levels.length; i++) {
    if (levels[i] > levels[i - 1] + 1e-6 && levels[i - 1] <= levels[i - 2] + 1e-6) starts.push(i / 60)
  }
  assert.ok(starts.length >= 4)
  for (let i = 0; i + 3 < starts.length; i++) assert.ok(starts[i + 3] - starts[i] >= 1)
  assert.ok(Math.max(...levels) < 1)
})

test('reduced motion keeps every effect still and the house lamps find the viewer after their wave', () => {
  const lights = new ShowLights()
  const player = { song: { show: 'red', bpm: 165 }, lightingTime: 0 }
  for (let i = 0; i < 20; i++) lights.react('star')
  lights.finishSong()
  lights.update(player, 0, 1 / 60, true, { ...settings, reduced: true })
  assert.equal(lights.climaxes, 0)
  assert.deepEqual([lights.heat, lights.lasers, lights.house, lights.blinder, lights.spot], [0, 0, 0, 0, 0])
  assert.deepEqual(lights.glare.toArray(), [0, 0, 0])
  assert.ok(lights.sparkAge === Infinity && lights.confettiAge === Infinity)

  lights.update(player, 0, 1 / 60, true, settings)
  const house = houseBeams(lights)
  house.focus.point.set(1.2, -0.4, 15.6)
  lights.react('wave')
  lights.update(player, 0, 0.5, true, settings)
  assert.equal(lights.spot, 0, 'only a wave from the viewer')
  lights.react('wave', true)
  lights.update(player, 0, 0.5, true, settings)
  house.focus.weight = lights.spot
  assert.equal(house.focus.weight, 1)
  house.update(false, false, 1)
  const { source, aimAt } = house.uniforms
  for (const i of [2, 3]) {
    const toward = house.focus.point.clone().sub(source.value[i]).normalize()
    assert.ok(aimAt.value[i].dot(toward) > 0.9999)
  }
  for (let i = 0; i < 6; i++) lights.update(player, 0, 0.5, true, settings)
  assert.equal(lights.spot, 0)
  // Holding the button renews the wave without swinging the lamps away.
  lights.react('wave', true)
  for (let frame = 0; frame < 60 * 5; frame++) {
    if (frame % 30 === 0) lights.react('wave', true)
    lights.update(player, 0, 1 / 60, true, settings)
    if (frame > 25) assert.ok(lights.spot > 0.99)
  }
})

// Where the line of sight to p meets the wall, and how far that is outside
// the video, in metres. Negative where the video covers p.
function clearOfPlayer(p, eye, halfWidth, height) {
  const k = eye.z / (eye.z - p.z)
  const x = eye.x + (p.x - eye.x) * k
  const y = eye.y + (p.y - eye.y) * k
  const dx = Math.abs(x) - halfWidth
  const dy = Math.abs(y - height / 2) - height / 2
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0)
}

test('beams swung toward the seats never reach the video from any seat or view', () => {
  const lights = new ShowLights()
  const wall = { value: new Vector2() }
  const beams = createFrontBeams(lights, wall, null)
  const { source, axis, reach } = beams.mesh.material.uniforms
  // The six views as the venue places them on a desktop, where the first
  // person eye is below the deck, and on a phone, where every view is raised.
  // Then a few other seats.
  const eyes = [
    [-0.05, -0.15, 15.13],
    [0, 2.25, 26],
    [0, 1.4, 10.5],
    [-10, 2.3, 19],
    [10, 2.3, 19],
    [0, 6.5, 30],
    [0, 4.58, 26],
    [0, 3.73, 10.5],
    [-10, 4.63, 19],
    [10, 4.63, 19],
    [0, 8.83, 30],
    [-6.2, 1.7, 13],
    [6.8, 2.1, 19],
  ].map(([x, y, z]) => new Vector3(x, y, z))
  let closest = Infinity
  for (const [halfWidth, stretch] of [
    [8, 1],
    [8, 1.25],
    [2.53, 1],
  ]) {
    for (const eye of eyes) {
      for (let step = 0; step < 60; step++) {
        lights.cue.set(step * 0.73, step * 0.61, (step % 7) / 6, 1)
        lights.rush = step % 5 === 0 ? 1 : 0
        beams.update(eye, halfWidth, stretch, true)
        assert.ok(beams.mesh.visible)
        for (let i = 0; i < source.value.length; i++) {
          const from = source.value[i]
          const dir = axis.value[i]
          const across = new Vector3().crossVectors(dir, eye.clone().sub(from).normalize()).normalize()
          for (let f = 0; f <= 1; f += 0.05) {
            const t = f * reach.value[i]
            const radius = 0.12 + 0.062 * t
            for (const side of [-1, 0, 1]) {
              const p = from
                .clone()
                .addScaledVector(dir, t)
                .addScaledVector(across, side * radius)
              closest = Math.min(closest, clearOfPlayer(p, eye, halfWidth, 9 * stretch))
            }
          }
          // The lens bloom, at most 0.52 m across at the lamp, stays off the video too.
          const bloom = (0.52 * eye.z) / (eye.z - from.z)
          closest = Math.min(closest, clearOfPlayer(from, eye, halfWidth, 9 * stretch) - bloom)
          // The eye stays outside every cone.
          const toEye = eye.clone().sub(from)
          const along = toEye.dot(dir)
          const miss = toEye.clone().addScaledVector(dir, -along).length()
          assert.ok(miss > 0.12 + 0.062 * along, 'beam ' + i + ' would shine straight into the eye')
        }
      }
    }
  }
  assert.ok(closest > 0.3, 'a beam came within ' + closest.toFixed(2) + ' m of the video')
})

test('CO2 and low fog follow the song, the finale and a drop the microphone hears', () => {
  assert.deepEqual(
    ['anthem', 'ballad', 'talk'].map((name) => {
      const song = { show: 'red', bpm: name === 'anthem' ? 170 : name === 'ballad' ? 80 : 130 }
      const { co2, fog, sweeps } = resolveProfile(
        song,
        name === 'talk' ? { title: 'MC', bpm: 130 } : undefined,
      )
      return [co2, fog, sweeps > 0.3]
    }),
    [
      [1, 0.2, true],
      [0, 1, true],
      [0, 0, false],
    ],
  )
  const off = resolveProfile({ show: 'red', bpm: 170 }, undefined, 'off')
  assert.deepEqual([off.sweeps, off.co2, off.fog], [0, 0, 0])

  const lights = new ShowLights()
  const player = { song: { show: 'red', bpm: 140 }, chapter: undefined, lightingTime: 0 }
  const run = (seconds, accent, tapped = false) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      const pulse = tapped ? Math.exp(-((t * 2.33) % 1) * 12) : accent
      lights.update(player, 0, 1 / 60, true, {
        ...settings,
        quiet: false,
        rhythm: { fraction: null, accent: pulse, measured: null, listening: !tapped },
      })
    }
  }
  run(20, 0)
  assert.ok(lights.co2Age > 15, 'an arena song does not open on CO2')
  // A tapped tempo pulses on every beat and is never a drop.
  run(6, 0, true)
  assert.ok(lights.co2Age > 20)
  run(4, 0)
  run(0.1, 1)
  assert.ok(lights.co2Age < 0.2 && lights.rush > 0, 'a strong beat after a quiet stretch fires CO2')
  run(1, 0)
  run(3.5, 0)
  run(0.1, 1)
  assert.ok(lights.co2Age > 4, 'not again within ten seconds')

  // Hits every half second keep the beams near the seats without flicker.
  let steepest = 0
  for (let n = 0; n < 8; n++) {
    lights.hit(1)
    for (let t = 0; t < 0.5; t += 1 / 60) {
      const before = lights.rush
      run(1 / 60, 0)
      steepest = Math.max(steepest, before - lights.rush)
    }
  }
  assert.ok(
    lights.rush > 0.4 && steepest < 0.02,
    'the sweep fell by ' + steepest.toFixed(3) + ' in one frame',
  )

  player.song = { show: 'red', bpm: 80 }
  run(10, 0)
  assert.ok(lights.fog > 0.9, 'a ballad lays down the fog')
  player.chapter = { start: 0, title: 'MC', bpm: 80 }
  run(10, 0)
  assert.ok(lights.fog < 0.05, 'and the talk clears it')
})
