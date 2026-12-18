import * as T from 'three'
import { StageDiffusion } from '../src/stage-diffusion.ts'

// Render a test chart in its own small WebGL context. A tint over an otherwise
// sharp image cannot pass this test. Never sample the embedded player.
export function measureDiffusion() {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(640, 512, false)
  const camera = new T.Camera()
  const chart = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `void main() {
        float stripe = step(2., mod(gl_FragCoord.x, 4.));
        gl_FragColor = vec4(vec3(stripe), 1.);
      }`,
    }),
  )
  const diffusion = new StageDiffusion()
  const gl = renderer.getContext()
  const contrast = (x, y) => {
    const pixels = new Uint8Array(32)
    gl.readPixels(x, 512 - y - 1, 8, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const red = pixels.filter((_, i) => i % 4 === 0)
    return Math.max(...red) - Math.min(...red)
  }
  const samples = []
  for (const [portrait, studio, tilt] of [
    [true, true, 0],
    [false, true, 0],
    [false, true, 0.1],
    [false, true, -0.1],
    [false, false, 0],
    [true, true, 0],
  ]) {
    const width = portrait ? 216 : 512
    const height = portrait ? 384 : 288
    const left = (640 - width) / 2
    renderer.render(chart, camera)
    diffusion.draw(renderer, left, 420, width, height, portrait, false, tilt, studio)
    // The far lower corner moves up by 1/11th of the screen at 0.1 tilt.
    const far = tilt > 0 ? left + width - 8 : left
    const rise = Math.round((height * Math.abs(tilt)) / (1 + Math.abs(tilt)))
    samples.push({
      portrait,
      studio,
      tilt,
      left: contrast(left - 8, 360),
      right: contrast(left + width, 360),
      floor: contrast(320, 421 - Math.round(rise / 2)),
      far: contrast(far, 421 - rise),
      below: contrast(far, 421),
      crowd: contrast(320, 495),
      error: gl.getError(),
    })
  }
  diffusion.dispose()
  chart.geometry.dispose()
  chart.material.dispose()
  renderer.dispose()
  return samples
}
