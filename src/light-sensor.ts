export type Reading = { r: number; g: number; b: number; strength: number }

function sample(sum: Float64Array) {
  const [r, g, b, brightness, total] = sum
  const max = Math.max(r, g, b)
  if (!max) return null
  const strength = Math.min(1, Math.sqrt(brightness / (255 * total)))
  return { r: r / max, g: g / max, b: b / max, strength }
}

/** Estimate the stage wash from one small RGBA frame in display colour space. */
export function detectLight(pixels: Uint8ClampedArray, width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    pixels.length !== width * height * 4
  )
    return null

  // The hall, left and right wings, overhead truss and front deck.
  // Use independent pools so pink rigging can coexist with cyan LEDs.
  const pools = Array.from({ length: 5 }, () => new Float64Array(5))
  for (let y = 0; y < height; y++) {
    const dy = (2 * y + 1) / height - 1
    if (height >= 20 && dy > 0.91) continue
    for (let x = 0; x < width; x++) {
      const i = 4 * (y * width + x)
      const red = pixels[i],
        green = pixels[i + 1],
        blue = pixels[i + 2]
      const peak = Math.max(red, green, blue)
      if (peak < 10 || !pixels[i + 3]) continue // Letterboxing and near-black noise

      // Favour the wings over a face in the middle and titles along the bottom.
      const dx = (2 * x + 1) / width - 1
      const edge = 0.03 + dx ** 4 + 0.2 * dy ** 4
      const saturation = (peak - Math.min(red, green, blue)) / peak
      // Keep a small neutral contribution so a white cue can still take over.
      const weight = edge * (0.04 + saturation ** 3) * (pixels[i + 3] / 255)
      // Avoid the very last few pixels where a player progress line can
      // dominate a dark scene. Corners belong to the roof or deck.
      const zone = dy < -0.58 ? 3 : dy > 0.52 ? 4 : dx < -0.5 ? 1 : dx > 0.5 ? 2 : 0
      const perimeter = zone >= 3 || (zone !== 0 && dy > -0.5 && dy < 0.44)
      for (let part = 0; part <= (perimeter ? 1 : 0); part++) {
        const sum = pools[part ? zone : 0]
        const w =
          part && zone >= 3
            ? ((0.08 + saturation * saturation) * (0.3 + Math.abs(dx)) * pixels[i + 3]) / 255
            : weight
        sum[0] += w * red
        sum[1] += w * green
        sum[2] += w * blue
        sum[3] += w * peak
        sum[4] += w
      }
    }
  }
  const hall = sample(pools[0])
  if (!hall) return null
  return { ...hall, zones: pools.slice(1).map((sum) => (sum[4] < 0.22 ? hall : (sample(sum) ?? hall))) }
}
