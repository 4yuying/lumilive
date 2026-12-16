import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapterAt, chaptersFor, debutId, debutSingleId } from '../src/setlist.ts'
import { detectedWash, ShowLights } from '../src/cues.ts'
import { detectProfile } from '../src/show-profile.ts'

const options = { blend: true, reduced: true, level: 1, quiet: true, parallax: false }
const debut = { id: debutId, show: 'blue' }
const cut = { id: debutSingleId, show: 'blue' }

test('the debut includes six numbers, with separate profiles for the letter, Q&A and photos', () => {
  const chapters = chaptersFor(debutId)
  for (const [index, mark] of chapters.entries()) {
    assert.equal(chapterAt(debutId, mark.start), mark)
    assert.equal(chapterAt(debutId, mark.start - 0.01), chapters[index - 1])
  }
  assert.deepEqual(
    chapters.filter((mark) => detectProfile(debut, mark) !== 'talk').map((mark) => mark.start),
    [105, 300, 2013, 2192, 3968, 4405],
  )
  assert.equal(detectProfile(debut, chapterAt(debutId, 2300)), 'anthem')
  assert.equal(detectProfile(debut, chapterAt(debutId, 4200)), 'ballad')
  assert.equal(chaptersFor(debutSingleId), undefined)
})

test('debut scenery and four-zone cues follow seeks and the single cut, respecting viewer overrides', () => {
  const lights = new ShowLights()
  const sample = (song, position, overrides) => {
    const chapter = chapterAt(song.id, position)
    const player = { song, position, chapter, lightingTime: position - (chapter?.start ?? song.start ?? 0) }
    lights.update(player, 0, 0.1, true, { ...options, ...overrides })
    return lights.spill
  }
  sample(debut, 600)
  assert.equal(lights.backdrop, 'pastel')
  assert.ok(lights.zones[0].x > lights.zones[0].y && lights.zones[1].y > lights.zones[1].x)
  const gold = sample(debut, 2033)
  assert.equal(lights.backdrop, 'diamonds')
  const [left, , roof, floor] = lights.zones
  assert.ok(left.x > left.z && roof.y > roof.z && floor.z > floor.y)
  assert.notEqual(sample(debut, 2115), gold)
  assert.equal(sample(debut, 2033), gold)
  const violet = sample(cut, 110)
  assert.equal(sample(debut, 4518), violet)
  assert.equal(sample({ ...cut, start: 105 }, 110), violet)
  assert.notEqual(sample(cut, 160), violet)
  const screenLight = detectedWash({ r: 0, g: 1, b: 0.2, strength: 1 })
  assert.equal(sample(cut, 110, { screenLight }), screenLight.spill)
  assert.ok(lights.zones.every((z) => !z.w))
  assert.notEqual(sample(cut, 110, { mood: 'red' }), violet)
  sample({ ...cut, scene: 'blue' }, 110)
  assert.equal(lights.backdrop, undefined)
  assert.ok(lights.zones.every((z) => !z.w))
  sample(debut, 150)
  sample({ id: '88dUBcRyO8w', show: 'blue' }, 0)
  assert.equal(lights.backdrop, undefined)
  assert.ok(lights.zones.every((z) => !z.w))
})
