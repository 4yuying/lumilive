import assert from 'node:assert/strict'
import test from 'node:test'
import { detectLight } from '../src/light-sensor.ts'

function sample(paint, width = 40, height = 24) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = paint((x + 0.5) / width, (y + 0.5) / height)
      pixels.set([r, g, b, a], 4 * (y * width + x))
    }
  }
  return detectLight(pixels, width, height)
}

test('saturated blue stays bright, with the same hue under dimmer lights', () => {
  const bright = sample(() => [16, 64, 192])
  const dim = sample(() => [4, 16, 48])
  for (const light of [bright, dim]) {
    assert.ok(Math.abs(light.r - 1 / 12) < 0.001)
    assert.ok(Math.abs(light.g - 1 / 3) < 0.001)
    assert.equal(light.b, 1)
  }
  assert.ok(bright.strength > 0.8 && bright.strength <= 1)
  assert.ok(dim.strength > 0 && dim.strength < 0.6)
})

test('the stage sides outweigh a close-up face, white captions and black bars in either orientation', () => {
  for (const [w, h] of [
    [40, 24],
    [24, 40],
  ]) {
    const light = sample(
      (x, y) => {
        if (y < 0.1 || y > 0.9) return [2, 1, 4]
        if (y > 0.76) return [255, 255, 255]
        if (x > 0.14 && x < 0.86) return [255, 189, 146]
        return [24, 70, 205]
      },
      w,
      h,
    )
    assert.ok(light.r < 0.25 && light.g < 0.45 && light.b === 1)
    assert.ok(light.strength > 0.8)
  }
})

test('warm lighting is preserved even with pillarboxing and transparent pixels', () => {
  const light = sample((x) => {
    if (x < 0.25) return [0, 0, 0]
    if (x > 0.75) return [0, 255, 255, 0]
    return [240, 90, 12]
  })
  assert.equal(light.r, 1)
  assert.ok(Math.abs(light.g - 0.375) < 0.001 && Math.abs(light.b - 0.05) < 0.001)
  assert.ok(light.strength > 0.95)
})

test('white and grey washes return neutral light at different intensities', () => {
  const white = sample(() => [255, 255, 255])
  const grey = sample(() => [80, 80, 80])
  for (const light of [white, grey]) {
    assert.deepEqual([light.r, light.g, light.b], [1, 1, 1])
  }
  assert.ok(white.strength > 0.99 && white.strength <= 1)
  assert.ok(grey.strength > 0 && grey.strength < white.strength)
})

test('black, transparent and incomplete frames have no lighting signal', () => {
  assert.equal(
    sample(() => [0, 0, 0]),
    null,
  )
  assert.equal(
    sample(() => [255, 255, 255, 0]),
    null,
  )
  assert.equal(detectLight(new Uint8ClampedArray(4), 40, 24), null)
  assert.equal(detectLight(new Uint8ClampedArray(0), 0, 0), null)
})

test('separates roof, deck and opposing wings even with a large neutral centre', () => {
  for (const [width, height] of [
    [40, 24],
    [24, 40],
  ]) {
    const seen = sample(
      (x, y) => {
        if (y < 0.22) return [235, 25, 75]
        if (y > 0.96) return [235, 0, 0]
        if (y > 0.74) return [53, 98, 254]
        if (x < 0.24) return [126, 23, 238]
        if (x > 0.76) return [15, 230, 182]
        return [255, 255, 255]
      },
      width,
      height,
    )
    const [left, right, roof, deck] = seen.zones
    assert.ok(left.b === 1 && left.g < 0.12 && left.r > 0.45)
    assert.ok(right.g === 1 && right.r < 0.1 && right.b > 0.7)
    assert.ok(roof.r === 1 && roof.g < 0.15 && roof.b < 0.35)
    assert.ok(deck.b === 1 && deck.r < 0.26 && deck.g < 0.41)
  }
})

test('an obscured bank inherits the measured hall colour', () => {
  const seen = sample((x) => (x < 0.27 ? [0, 0, 0] : [74, 148, 251]))
  assert.ok(Math.abs(seen.zones[0].r - seen.r) < 0.0001)
  assert.ok(seen.zones[0].b === 1)
})
