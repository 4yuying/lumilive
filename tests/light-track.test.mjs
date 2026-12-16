import assert from 'node:assert/strict'
import test from 'node:test'
import { LightDraft, TrackLights, validLightTrack } from '../src/light-track.ts'
import { showOptions, songHash } from '../src/show-options.ts'

const red = { r: 1, g: 0.1, b: 0.2, strength: 1 }
const blue = { r: 0.3, g: 0.5, b: 1, strength: 1 }
const green = { r: 0.3, g: 1, b: 0.5, strength: 1 }

test('lighting round trip preserves four presets, later seeks, gaps and station choices', () => {
  const draft = new LightDraft()
  assert.equal(draft.sample(-1, [red, red, red, red]), false)
  const start = [red, green, blue, blue]
  draft.sample(8, start)
  draft.sample(2, start)
  assert.equal(draft.sample(3, [red, red, red, red]), false)
  draft.sample(4, start)
  draft.sample(0, [blue, blue, blue, blue])
  assert.equal(draft.seconds, 8)
  const encoded = draft.encode()
  assert.equal(validLightTrack(encoded), encoded)
  const hash = songHash({
    id: '9AmTzWOnS3U',
    start: 0,
    linked: true,
    scene: 'night',
    sticks: '#8896ff',
    lightTrack: encoded,
  })
  const parsed = showOptions(new URLSearchParams(hash.split('?')[1]))
  assert.equal(parsed.lightTrack, encoded)
  assert.equal(parsed.scene, 'night')
  assert.equal(parsed.sticks, '#8896ff')
  const track = new TrackLights()
  const values = track.at(encoded, 3.9)
  assert.ok(values.zones[0].x > values.zones[0].z && values.zones[1].y > values.zones[1].x)
  assert.equal(values.spill, track.at(encoded, 5.5).spill)
  assert.equal(track.at(encoded, 6), undefined)
  assert.equal(values.spill, track.at(encoded, 8).spill)
  assert.notEqual(values.spill, track.at(encoded, 0).spill)
  assert.equal(track.at(encoded, 10), undefined)
  assert.equal(track.at(undefined, 0), undefined)
})

test('additional lighting passes preserve older times and replace only the newly sampled slots', () => {
  const first = new LightDraft()
  first.sample(0, [red, red, red, red])
  first.sample(2, [red, red, red, red])
  const next = new LightDraft()
  next.sample(2, [green, green, green, green])
  next.sample(8, [blue, blue, blue, blue])
  const merged = next.encode(first.encode())
  const track = new TrackLights()
  assert.equal(track.at(merged, 0).spill, track.at(first.encode(), 0).spill)
  assert.equal(track.at(merged, 2).spill, track.at(next.encode(), 2).spill)
  assert.equal(track.at(merged, 4), undefined)
  assert.equal(track.at(merged, 8).spill, track.at(next.encode(), 8).spill)
  assert.equal(next.seconds, 4)
  assert.equal(track.at(next.encode(), 0), undefined)
})

test('rejects overlapping, oversized and invalid light tracks', () => {
  for (const data of [
    null,
    '',
    '0.0.0',
    '1.1.0-1.2.0',
    'zzzz.1.1',
    '0.1.ffff',
    '0.1.-1',
    '1.1.1!',
    '0.2.1-'.repeat(900),
  ]) {
    assert.equal(validLightTrack(data), undefined)
  }
})
test('long sets limit link size, retain dark gaps and downsample by dominant cue', () => {
  const draft = new LightDraft()
  for (let i = 0; i < 18000; i++) {
    if (i >= 4000 && i < 4030) continue
    const light = i % 8 === 0 ? red : blue
    draft.sample(i * 2, [light, light, light, light])
  }
  const value = draft.encode()
  assert.ok(value.length <= 3072 && validLightTrack(value))
  const track = new TrackLights()
  assert.equal(track.at(value, 8024), undefined)
  const light = track.at(value, 18022).zones[0]
  assert.ok(light.z > light.x)
})
