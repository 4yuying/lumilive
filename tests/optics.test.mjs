import assert from 'node:assert/strict'
import test from 'node:test'
import { Vector3 } from 'three'
import { ShowLights } from '../src/cues.ts'
import { houseBeams } from '../src/house-beams.ts'

test('moving lights face the rear and balcony seats only during a sweep', () => {
  const lights = new ShowLights()
  const house = houseBeams(lights)
  const { source, aimAt } = house.uniforms
  const direction = new Vector3()
  for (const studio of [false, true]) {
    for (const eye of [
      new Vector3(0, 2.25, 26),
      new Vector3(-5.5, 2.3, 22),
      new Vector3(5.5, 2.3, 22),
      new Vector3(0, 6.5, 30),
    ]) {
      let peak = 0
      let low = 1
      for (let frame = 0; frame < 300; frame++) {
        lights.cue.set(frame / 10, frame / 5, 0.2, 1)
        house.update(studio, false, 1)
        let closest = 0
        for (let i = 0; i < source.value.length; i++) {
          const view = direction.subVectors(eye, source.value[i]).normalize()
          closest = Math.max(closest, view.dot(aimAt.value[i]))
        }
        peak = Math.max(peak, closest)
        low = Math.min(low, closest)
      }
      assert.ok(peak > 0.985 && low < 0.965, `sweep at ${eye.toArray()} reached ${low} to ${peak}`)
    }
  }
})

test('the shared beam power dims in a quiet room and clears when disabled', () => {
  const lights = new ShowLights()
  const house = houseBeams(lights)
  const power = house.uniforms.power.value
  lights.cue.set(3, 6, 1, 1)
  lights.calm = 0
  house.update(false, false, 1)
  const bright = power.slice()
  lights.calm = 1
  house.update(false, false, 1)
  assert.ok(power.every((value, index) => value > 0 && value < bright[index]))
  house.update(false, true, 1)
  assert.ok(power.every((value) => value === 0))
  lights.cue.w = 0
  house.update(false, false, 1)
  assert.ok(power.every((value) => value === 0))
})
