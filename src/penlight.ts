import * as T from 'three'
import { createHand } from './hand'
import type { ShowLights } from './cues'

// Ease into the edge of the swing so the wrist never snaps into place.
function easeMin(value: number, limit: number) {
  const blend = Math.max(0, 0.024 - Math.abs(value - limit))
  return Math.min(value, limit) - (blend * blend) / 0.096
}

// A separate transparent foreground keeps the spectator's chosen light colour
// independent of the stage wash. Only draw its small right-hand viewport on demand.
export class Penlight {
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(54, 1, 0.01, 5)
  private hand = createHand()
  private tip = new T.Vector3()
  private renderer?: T.WebGLRenderer
  private start = -Infinity
  private end = -Infinity
  private matchStage = false
  private personalColor = ''
  private renderedColor = ''
  private width = 0
  private height = 0

  constructor(private canvas: HTMLCanvasElement) {
    this.scene.add(this.hand.root)
  }

  wave(color: string, matchStage: boolean) {
    const now = performance.now()
    if (now > this.end) this.start = now
    this.end = now + 2460
    this.matchStage = matchStage
    this.personalColor = color
  }

  update(
    ms: number,
    lights: ShowLights,
    w: number,
    h: number,
    videoWidth: number,
    videoBottom: number,
    visible: boolean,
  ) {
    if (!visible || ms > this.end || ms < this.start) {
      this.canvas.hidden = true
      if (!visible) this.end = -Infinity
      return
    }
    if (!this.renderer) {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true })
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
    }
    this.canvas.hidden = false
    if (w !== this.width || h !== this.height) {
      this.width = w
      this.height = h
      const crop = Math.floor(w * 0.5)
      this.renderer.setSize(w - crop, h, false)
      this.camera.setViewOffset(w, h, crop, 0, w - crop, h)
    }
    const rise =
      T.MathUtils.smoothstep(ms - this.start, 0, 310) * T.MathUtils.smoothstep(this.end - ms, 0, 385)
    const { sync, grade, cue } = lights
    const color = lights.stickColor ?? this.personalColor
    if (color !== this.renderedColor) {
      this.renderedColor = color
      this.hand.setColor(color)
    }
    this.hand.illuminate(grade, sync.y, this.matchStage && !lights.stickColor)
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
    const y = gripY + 0.58 * (1 - rise) + 0.022 * Math.sin(phase * 2) - 0.026 * sync.y
    const depth = 0.59
    const height = 2 * depth * Math.tan(T.MathUtils.degToRad(this.camera.fov / 2))
    const pixel = height / h
    const wrist = this.hand.root
    wrist.scale.setScalar(scale)
    wrist.position.set(x * pixel, (0.5 - y) * height, -depth)
    wrist.rotation.set(-0.12 + 0.14 * Math.cos(phase), 0.04, 0.15 + 0.32 * swing)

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
