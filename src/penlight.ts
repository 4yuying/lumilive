import * as T from 'three'
import { createHand } from './hand'
import { stickColors, violetEnd } from './penlight-colors'
import type { ShowLights } from './cues'

// Ease into the edge of the swing so the wrist never snaps into place.
function easeMin(value: number, limit: number) {
  const blend = Math.max(0, 0.024 - Math.abs(value - limit))
  return Math.min(value, limit) - (blend * blend) / 0.096
}

const liftTime = 200
const lowerTime = 380

// Sweep a single translucent ribbon through the last 210 ms of actual wrist
// poses. A brighter ridge traces the cap and fades out at each turnaround.
function makeTrail() {
  const profile = [
    [0.28, 0],
    [0.58, 0.15],
    [0.91, 0.26],
    [0.97, 0.56],
    [1.05, 0],
  ]
  const lifetime = 210
  const columns = 16
  const times = new Float64Array(columns)
  const geometry = new T.PlaneGeometry(1, 1, columns - 1, profile.length - 1)
  const points = geometry.attributes.position as T.BufferAttribute
  const colors = new T.BufferAttribute(new Float32Array(points.count * 4), 4)
  points.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('color', colors.setUsage(T.DynamicDrawUsage))
  const material = new T.MeshBasicMaterial({
    transparent: true,
    vertexColors: true,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.OneFactor,
    blendDstAlpha: T.OneMinusSrcAlphaFactor,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  const tint = new T.Color()
  function trace(ms: number, wrist: T.Vector3, axis: T.Vector3, grade: T.Matrix3 | null, reset: boolean) {
    reset ||= ms - times[0] > lifetime
    times.copyWithin(1, 0)
    times[0] = ms
    material.color.copy(tint)
    if (grade) material.color.applyMatrix3(grade)
    material.color.convertSRGBToLinear()
    for (let row = 0; row < profile.length; row++) {
      const [length, alpha] = profile[row]
      const first = row * columns
      if (!reset) points.array.copyWithin(first * 3 + 3, first * 3, (first + columns - 1) * 3)
      points.setXYZ(first, wrist.x + length * axis.x, wrist.y + length * axis.y, wrist.z + length * axis.z)
      for (let i = 0; i < columns; i++) {
        if (reset) points.copyAt(first + i, points, first)
        const fade = 1 - T.MathUtils.smoothstep(ms - times[i], 0, lifetime)
        colors.setXYZW(first + i, 1, 1, 1, alpha * fade)
      }
    }
    points.needsUpdate = colors.needsUpdate = true
  }
  return { mesh, tint, trace }
}

// A separate transparent foreground keeps the spectator's chosen light colour
// independent of the stage wash. Only draw its small right-hand viewport on demand.
export class Penlight {
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(54, 1, 0.01, 5)
  private hand = createHand()
  private trail = makeTrail()
  private tip = new T.Vector3()
  private renderer?: T.WebGLRenderer
  private start = -Infinity
  private end = -Infinity
  private press = -Infinity
  private previous = 0
  private accent = 0
  private renderedColor = ''
  private width = 0
  private height = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.scene.add(this.hand.root, this.trail.mesh)
  }

  wave() {
    const now = performance.now()
    // A second tap during the descent lifts from exactly the current height.
    const remaining = this.end - now
    if (remaining < lowerTime) this.start = now - liftTime * Math.max(0, remaining / lowerTime)
    this.press = now
    this.end = now + 2460
  }

  update(
    ms: number,
    lights: ShowLights,
    w: number,
    h: number,
    videoWidth: number,
    videoBottom: number,
    visible: boolean,
    guest: boolean,
  ) {
    if (!visible || ms > this.end) {
      if (!this.canvas.hidden) this.canvas.hidden = true
      this.accent = 0
      if (!visible) this.end = -Infinity
      return
    }
    if (ms < this.start) return
    if (!this.renderer) {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true })
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    }
    const resized = w !== this.width || h !== this.height
    const resetTrail = resized || !!this.canvas.hidden
    if (this.canvas.hidden) this.canvas.hidden = false
    if (resized) {
      this.width = w
      this.height = h
      const crop = Math.floor(w * 0.5)
      this.renderer.setSize(w - crop, h, false)
      this.camera.setViewOffset(w, h, crop, 0, w - crop, h)
    }
    const rise =
      T.MathUtils.smoothstep(ms - this.start, 0, liftTime) *
      T.MathUtils.smoothstep(this.end - ms, 0, lowerTime)
    // Each tap adds a short push without restarting the shared musical phase.
    const push = 1 - T.MathUtils.smoothstep(ms - this.press, 65, 340)
    const dt = T.MathUtils.clamp(ms - this.previous, 0, 70)
    this.previous = ms
    this.accent += (push - this.accent) * (1 - Math.exp(-dt / 53))
    const { sync, grade, cue } = lights
    // Read through the whole swing, including a change made while holding.
    const match = guest && !lights.palette.manual && !lights.stickColor
    const color = match ? stickColors.藍紫 : lights.palette.color
    if (color !== this.renderedColor) {
      this.renderedColor = color
      this.hand.setColor(color)
      this.trail.tint.set(color === stickColors.藍紫 ? violetEnd : color).convertLinearToSRGB()
    }
    this.hand.illuminate(grade, sync.y + 0.72 * this.accent, match)
    const phase = (cue.y + 0.5) * Math.PI
    const swing = Math.sin(phase)
    const wing = (w - videoWidth) / 2
    const below = wing < h * 0.19
    const gripY = below ? T.MathUtils.clamp(videoBottom / h + 0.21, 0.72, 0.88) : 0.77
    const span = below
      ? Math.min(w * 0.52, h * T.MathUtils.clamp(gripY - videoBottom / h, 0.13, 0.27))
      : Math.min(h * 0.41, wing * 1.18)
    const scale = span / (h * 0.54)
    const x = below ? w * 0.31 - span * 0.08 * swing : videoWidth / 2 + span * (0.54 - 0.085 * swing)
    const y = gripY + 0.58 * (1 - rise) + 0.022 * Math.sin(phase * 2) - 0.026 * sync.y - 0.032 * this.accent
    const depth = 0.59
    const height = 2 * depth * Math.tan(T.MathUtils.degToRad(this.camera.fov / 2))
    const pixel = height / h
    const wrist = this.hand.root
    wrist.scale.setScalar(scale)
    wrist.position.set(x * pixel, (0.5 - y) * height, -depth)
    wrist.rotation.set(-0.12 + 0.14 * Math.cos(phase), 0.04, 0.15 + (0.32 + 0.045 * this.accent) * swing)

    // Follow the perspective of the real tube, including the change in depth
    // as it tilts. Move the entire hand along the stage, never shorten the tube.
    const tip = this.tip.set(0, 0.3 * scale, 0).applyQuaternion(wrist.quaternion)
    const atTip = pixel * (1 - tip.z / depth)
    const radius = 0.03 * scale
    if (below) {
      const top = (h / 2 - videoBottom - 4) * atTip - tip.y - radius
      wrist.position.y = easeMin(wrist.position.y, top)
    } else {
      const left = (videoWidth / 2 + 4) * atTip - tip.x + radius
      wrist.position.x = -easeMin(-wrist.position.x, -left)
    }
    this.trail.trace(ms, wrist.position, tip, match ? grade : null, resetTrail)
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.scene.traverse((node) => {
      if (node instanceof T.Mesh) {
        node.geometry.dispose()
        node.material.dispose()
      }
    })
    this.renderer?.dispose()
  }
}
