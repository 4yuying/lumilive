import { RenderBudget } from './render-budget'
import type { PlayerLayout } from './player-layout'
import { Penlight } from './penlight'
import { Rhythm } from './rhythm'
import { TrackLights } from './light-track'
import { encoreAt, ShowLights, type Mood, type Wash } from './cues'
import { StageNote } from './stage-note'
import * as T from 'three'
import { createStage } from './lighting'
import { StageDiffusion } from './stage-diffusion'
import { createCrowd } from './crowd'
import { createHaze, hazeNoise } from './haze'
import { createPyro } from './pyro'
import { createLasers } from './lasers'
import { createFrontBeams } from './front-beams'
import { createSmoke } from './smoke'
import type { EffectMode } from './show-profile'
import type { StagePlayer } from './player'
import type { Cheer, Room } from './room'

export const views = [
  { name: '第一人稱', x: 0, y: 0, z: 0, size: 0.494, note: '從自己的座位看向舞台' },
  { name: '全場', x: 0, y: 2.25, z: 26, size: 0.487, note: '正中央看全場應援' },
  { name: '最前排', x: 0, y: 1.4, z: 10.5, size: 0.642, note: '靠近舞台看舞步' },
  { name: '左側席', x: -10, y: 2.3, z: 19, size: 0.51, note: '從左側看向主舞台' },
  { name: '右側席', x: 10, y: 2.3, z: 19, size: 0.51, note: '從右側看向主舞台' },
  { name: '二樓看台', x: 0, y: 6.5, z: 30, size: 0.39, note: '俯瞰整片螢光海' },
  { name: '前排中央', x: 0, y: 1.65, z: 11, size: 0.62, note: '' },
  { name: '中段走道', x: -5, y: 2.1, z: 18, size: 0.52, note: '' },
  { name: '後排全景', x: 0, y: 3.8, z: 29, size: 0.41, note: '' },
]

export const seatStart = views.findIndex((v) => v.name === '前排中央')

export class Venue {
  readonly rhythm: Rhythm
  private scene = new T.Scene()
  private renderer: T.WebGLRenderer
  private camera = new T.PerspectiveCamera(40, 1, 0.12, 90)
  private lights = new ShowLights()
  readonly palette = this.lights.palette
  colorWave = true
  private stage = createStage(this.lights)
  private diffusion = new StageDiffusion()
  crowd = createCrowd(this.stage.house)
  // Atmosphere and effects live in the canvas behind the player, never over it.
  private noise = hazeNoise()
  private haze = createHaze(this.lights, this.stage.house.uniforms, this.noise)
  private pyro = createPyro(this.lights)
  private lasers = createLasers(this.lights, this.noise)
  // The wall the player covers, in metres: half its width and its height.
  private wall = { value: new T.Vector2(8, 9) }
  private clouds = createSmoke(this.lights, this.wall, this.noise)
  // Light that comes toward the seats is drawn over the crowd, in a pass of
  // its own, and still stops at the player.
  private front = new T.Scene()
  private beams = createFrontBeams(this.lights, this.wall, this.noise)
  private cheerBar = document.getElementById('cheers')
  private heat = -1
  private climaxes = 0
  onClimax?: () => void
  // The settings describe which effects play now and why.
  onProfile?: () => void
  private profileKey = ''
  private spill = document.getElementById('spill')!
  private color = ''
  private input = new T.Vector2()
  private budget = new RenderBudget()
  private last = 0
  private offset = new T.Vector2()
  private dragOrigin = new T.Vector2()
  private dragId?: number
  private width = 1
  private height = 1
  private zoom = views[0].size
  private penlight = new Penlight(document.querySelector<HTMLCanvasElement>('#penlight')!)
  private videoWidth = 0
  private videoHeight = 0
  private videoLeft = 0
  private speakerLimit = 0
  private screenHalfWidth = 8
  private videoBottom = 0
  private screenTilt = 0
  private currentView = 0
  // Preserve an in-crowd horizon while keeping the nearest waving arms below the stage.
  lift = 0.66
  wave() {
    this.penlight.wave()
  }
  private anchor = new T.Vector3()
  private seatNumber = 0
  get firstPerson() {
    return this.currentView === 0
  }
  private perspective = new T.Matrix4()
  get seated() {
    return this.view >= seatStart
  }
  get view() {
    return this.currentView
  }
  set view(next: number) {
    const cut = this.firstPerson || next === 0 || this.seated || next >= seatStart
    this.currentView = next
    this.input.set(0, 0)
    this.offset.set(0, 0)
    if (cut) this.project(1)
  }
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  level = 1
  quiet = true
  blend = true
  mood: Mood = 'auto'
  effects: EffectMode = 'auto'
  // Moving lights swung toward the seats, and CO2 with low fog. Both on by default.
  sweeps = true
  smoke = true
  get profile() {
    return this.lights.profile
  }
  get measuredTempo() {
    return this.lights.measuredTempo
  }
  private syncedLight?: Wash
  private savedLighting = new TrackLights()
  set screenLight(light: Wash | undefined) {
    this.syncedLight = light
  }
  get screenLight() {
    return this.syncedLight ?? this.savedLighting.at(this.player.song.lightTrack, this.player.position)
  }
  parallax = true

  constructor(
    private canvas: HTMLCanvasElement,
    private layout: PlayerLayout,
    private player: StagePlayer,
    private room: Room,
  ) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setClearColor(0x03051a)
    this.rhythm = new Rhythm(player.track)
    this.camera.position.set(0, 2.25, 26)
    this.scene.add(this.stage.root, this.haze.mesh, this.pyro.root, this.lasers.mesh, this.clouds.root)
    this.front.add(this.beams.mesh)
    this.layout.onResize = this.resize
    this.resize()
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('lostpointercapture', this.up)
    canvas.addEventListener('pointerleave', this.leave)
    this.renderer.setAnimationLoop(this.render)
  }

  private down = (e: PointerEvent) => {
    if (this.seated || !e.isPrimary || e.button !== 0) return
    this.dragId = e.pointerId
    this.dragOrigin.set(e.clientX, e.clientY)
    this.canvas.setPointerCapture(e.pointerId)
  }
  private move = (e: PointerEvent) => {
    if (this.seated) return
    if (this.dragId === e.pointerId) {
      this.input.set(
        ((this.dragOrigin.x - e.clientX) / this.width) * 13,
        ((e.clientY - this.dragOrigin.y) / this.height) * 4.5,
      )
      this.input.clampScalar(-4, 4)
      this.input.y = T.MathUtils.clamp(this.input.y, -1.1, 2.5)
    } else if (e.pointerType === 'mouse' && !this.reduced && this.parallax) {
      this.input.set((e.offsetX / this.width - 0.5) * 1.36, (0.5 - e.offsetY / this.height) * 0.56)
    }
  }
  private up = () => {
    this.dragId = undefined
    this.input.set(0, 0)
  }
  private leave = () => {
    if (!this.dragId) this.input.set(0, 0)
  }

  private sizeBuffer() {
    const { width, height } = this.layout
    const ratio = this.budget.scale * Math.min(devicePixelRatio, 1.6, Math.sqrt(2900000 / (width * height)))
    if (this.width === width && this.height === height && this.renderer.getPixelRatio() === ratio)
      return false
    this.width = width
    this.height = height
    this.renderer.setDrawingBufferSize(width, height, ratio)
    return true
  }

  private resize = () => {
    const resized = this.sizeBuffer()
    const { videoWidth, videoHeight, videoLeft, videoBottom } = this
    this.project(1)
    // ResizeObserver runs after animation callbacks, just before paint.
    // Refit the cabinets and redraw the cleared canvas with the new player
    // bounds now, without advancing playback or the beat a second time.
    const refit = resized || videoWidth !== this.videoWidth || videoHeight !== this.videoHeight ||
      videoLeft !== this.videoLeft || videoBottom !== this.videoBottom
    if (refit && this.last && !document.hidden) this.draw(performance.now())
  }

  // Off-axis perspective. Render the room from the viewer's head, with the
  // physical 16 × 9 wall as a fixed window. Only objects off that plane shift.
  private project(k: number) {
    const w = this.width,
      h = this.height
    if (!w || !h) return
    const pov = this.firstPerson
    const occupied = this.room.self?.seat ?? 1
    if (occupied !== this.seatNumber) {
      this.seatNumber = occupied
      this.anchor.copy(this.crowd.getPosition(occupied))
      // Anchor the view just in front of the occupied place. Lift is applied separately.
      this.anchor.z -= 0.085
      k = 1
    }
    this.crowd.setViewer(pov ? occupied : null)
    const preset = views[this.view],
      eye = this.camera.position
    if (this.dragId === undefined && (!this.parallax || this.reduced)) this.input.set(0, 0)
    this.offset.lerp(this.input, k)
    this.zoom = T.MathUtils.lerp(this.zoom, preset.size, k)
    const { width, height, left, centerY, narrow, portrait, sideControls, speakerInset } =
      this.layout.fit(this.player.song, this.zoom)
    this.videoWidth = width
    this.videoHeight = height
    this.videoLeft = left
    this.videoBottom = centerY + height / 2
    // A portrait broadcast is a centre window on the same nine-metre set.
    // Its height, not the cropped width, sets the lens and the crowd scale.
    const scale = portrait ? height / 9 : width / 16
    // Use the narrower wing to absorb half-pixel rounding without shifting the player.
    this.speakerLimit = (width / 2 + Math.min(left, w - left - width) - speakerInset) / scale
    this.screenHalfWidth = width / (2 * scale)
    const stretch = height / (9 * scale)
    this.stage.root.scale.y = stretch
    this.wall.value.set(this.screenHalfWidth, 9 * stretch)
    this.crowd.sideSeating = !!sideControls
    // The tall player leaves only a narrow band above the two rows of
    // controls. Keep the cheering hands in it even from the wide camera.
    const tallPlayer = portrait && narrow && w < 690
    const mobile = narrow && !tallPlayer ? Math.max(0, h / w - 1) : 0
    // Keep the deck under the performer, including on a landscape phone.
    const seatLift = this.player.song.show === 'studio' ? 0.24 : 0.54
    const riser = sideControls ? 0.58 : tallPlayer ? (pov ? 0.44 : 0.93) : pov ? seatLift : 0
    this.crowd.root.position.y = -0.25 + riser
    if (pov) {
      eye.set(
        this.anchor.x + this.offset.x * 0.085 + this.lights.lean,
        this.anchor.y + this.crowd.root.position.y + this.lift + this.offset.y * 0.112 + this.lights.lift,
        this.anchor.z,
      )
    } else {
      const tx = preset.x + this.offset.x,
        ty = preset.y + this.offset.y + Math.min(2.7, mobile * 2) + riser
      eye.set(
        T.MathUtils.lerp(eye.x, tx, k),
        T.MathUtils.lerp(eye.y, ty, k),
        T.MathUtils.lerp(eye.z, preset.z, k),
      )
    }
    this.camera.aspect = w / h
    this.camera.fov = T.MathUtils.radToDeg(2 * Math.atan(h / (2 * eye.z * scale)))
    this.camera.updateProjectionMatrix()
    const m = this.camera.projectionMatrix
    m.elements[8] = (w - width - 2 * left - 2 * eye.x * scale) / w
    m.elements[9] = (2 * (centerY - h * 0.5 + (4.5 * stretch - eye.y) * scale)) / h
    // Project the DOM screen and the stage through the same horizontal
    // perspective. Keep the near edge full height and both edges in bounds.
    const angle = -Math.sign(preset.x) * Math.min(Math.abs(preset.x) * 0.016, 0.12, width / w * 0.25)
    const q = this.layout.tilt(angle, width)
    this.screenTilt = q
    if (q) {
      const cx = (2 * left + width) / w - 1, cy = 1 - 2 * centerY / h
      const r = width / w, a = q / r, b = 1 - a * cx, s = 1 - Math.abs(q)
      this.perspective.set(
        1 + cx * a, 0, 0, q * r + cx * (b - 1),
        cy * a, s, 0, cy * (b - s),
        a, 0, 1, b - 1,
        a, 0, 0, b,
      )
      m.premultiply(this.perspective)
    }
    this.camera.projectionMatrixInverse.copy(m).invert()
  }

  seat(seat: number) {
    const p = this.crowd.cheerPosition(seat)
    p.y += 0.9
    p.applyMatrix4(this.crowd.root.matrixWorld).project(this.camera)
    if (p.z > 1 || !isFinite(p.x)) return { x: 0.5, y: 0.79 }
    return {
      x: T.MathUtils.clamp(0.5 + p.x * 0.5, 0.07, 0.93),
      y: T.MathUtils.clamp(0.5 - p.y * 0.5, 0.67, 0.83),
    }
  }
  lightUp(kind: Cheer, self = false) {
    this.lights.react(kind, self)
  }
  finale = true
  finishSong() {
    this.lights.finishSong()
  }
  clearStreamers() {
    this.lights.confettiAge = Infinity
  }
  private chant = new StageNote(document.getElementById('encore')!)
  private encoreStart = -Infinity
  encore?: ReturnType<typeof encoreAt>
  startEncore() {
    this.encoreStart = performance.now()
    this.chant.show()
  }
  stopEncore() {
    if (this.encoreStart === -Infinity) return
    this.encoreStart = -Infinity
    this.encore = undefined
    this.chant.hide()
    this.lights.handClap.set(0, 0)
  }
  private render = (ms: number) => {
    if (document.hidden || ms - this.last < (this.reduced ? 95 : 15)) return
    const elapsed = ms - this.last
    const delta = Math.min(0.12, elapsed * 0.001)
    this.last = ms
    if (!this.reduced && this.budget.sample(elapsed)) {
      this.crowd.setCompact(this.budget.scale < 1)
      this.sizeBuffer()
    }
    const songTime = this.player.sampleTime()
    if (this.encoreStart !== -Infinity) {
      this.encore = encoreAt((performance.now() - this.encoreStart) / 1000, this.reduced)
      if (!this.encore) this.stopEncore()
      else this.chant.node.style.setProperty('--pulse', String(this.encore.hands ? this.encore.pulse : 1))
    }
    const beat = this.rhythm.advance(this.player.track, delta, songTime, this.player.rate)
    this.lights.update(this.player, beat, delta, songTime !== null, this)
    this.project(this.reduced ? 1 : 1 - Math.exp(-delta * 6.8))
    this.draw(ms)
  }

  private draw(ms: number) {
    const show = this.player.song.show
    const studio = show === 'studio'
    this.canvas.classList.toggle('studio', studio)
    const color = this.lights.spill
    if (this.color !== color) {
      this.spill.style.setProperty('--side', color)
      this.spill.style.setProperty('--ceiling', 'color-mix(in srgb,' + color + ' 28%,black)')
      this.spill.style.setProperty('--floor', 'color-mix(in srgb,' + color + ' 10%,black)')
      this.color = color
    }
    const { mobile } = this.layout
    const { theme, portrait = false } = this.player.song
    // In this wide shot the lower terrace continues past the camera crop.
    const terraces = studio && theme === 'rose' && !portrait
    this.canvas.classList.toggle('terraces', terraces)
    // A wave from the viewer's own seat pulls a pair of house lamps onto it.
    const { focus } = this.stage.house
    focus.weight = this.lights.spot
    if (focus.weight > 0) {
      focus.point.copy(this.anchor).add(this.crowd.root.position)
      focus.point.y += 0.35
    }
    this.stage.update(studio, this.reduced, portrait, mobile, theme, terraces)
    if (studio && (!theme || theme === 'rose'))
      this.stage.fitSpeakers(
        this.speakerLimit,
        this.screenHalfWidth,
        this.camera.position,
        portrait,
      )
    this.crowd.update(this.room.seconds, this.lights, this.reduced, this.camera, this.screenHalfWidth)
    const stretch = this.stage.root.scale.y
    this.haze.update(this.lights.profile.haze * (this.reduced ? 0.7 : 1))
    this.pyro.update(studio, this.reduced, stretch, this.crowd.root.position.y - 1.13)
    this.clouds.update(!studio, stretch, this.smoke && !this.reduced)
    this.beams.update(this.camera.position, this.screenHalfWidth, stretch, this.sweeps && !this.reduced)
    // Size of one drawing-buffer pixel at one metre, for the thinnest beams.
    const pixel = (2 * Math.tan(T.MathUtils.degToRad(this.camera.fov) / 2)) / this.renderer.domElement.height
    this.lasers.update(this.reduced, stretch, pixel)
    this.renderer.render(this.scene, this.camera)
    this.diffusion.draw(
      this.renderer,
      this.videoLeft,
      this.videoBottom,
      this.videoWidth,
      this.videoHeight,
      portrait,
      terraces,
      this.screenTilt,
      studio && mobile,
    )
    // Keep the stage depth for occlusion, but never sample arms or penlights
    // in the soft transition at the edge of the player.
    this.renderer.autoClear = false
    try {
      this.renderer.render(this.crowd.root, this.camera)
      if (this.beams.mesh.visible) this.renderer.render(this.front, this.camera)
    } finally {
      this.renderer.autoClear = true
    }
    this.showHeat()
    this.showProfile()
    this.penlight.update(
      ms,
      this.lights,
      this.width,
      this.height,
      this.videoWidth,
      this.videoBottom,
      !this.reduced,
      !this.room.self,
    )
  }

  private showProfile() {
    const key = this.lights.profile.name + (this.lights.measuredTempo === null ? '' : ' measured')
    if (key !== this.profileKey) {
      this.profileKey = key
      this.onProfile?.()
    }
  }

  // The cheer bar fills with the heat of the room. The finale is announced.
  private showHeat() {
    const heat = Math.round(this.lights.heat * 50) / 50
    if (heat !== this.heat) {
      this.heat = heat
      this.cheerBar?.style.setProperty('--heat', String(heat))
    }
    if (this.lights.climaxes !== this.climaxes) {
      this.climaxes = this.lights.climaxes
      this.onClimax?.()
    }
  }

  destroy() {
    this.renderer.setAnimationLoop(null)
    this.stopEncore()
    this.cheerBar?.style.removeProperty('--heat')
    this.layout.tilt(0, 1)
    this.layout.onResize = undefined
    this.canvas.removeEventListener('pointerdown', this.down)
    this.canvas.removeEventListener('pointermove', this.move)
    this.canvas.removeEventListener('lostpointercapture', this.up)
    this.canvas.removeEventListener('pointerleave', this.leave)
    const disposeMesh = (node: T.Object3D) => {
      if (node instanceof T.Mesh || node instanceof T.Points) {
        node.geometry.dispose()
        node.material.map?.dispose()
        node.material.dispose()
        if (node instanceof T.InstancedMesh) node.dispose()
      }
    }
    this.scene.traverse(disposeMesh)
    this.crowd.root.traverse(disposeMesh)
    this.front.traverse(disposeMesh)
    this.noise.dispose()
    this.pyro.dispose()
    this.rhythm.dispose()
    this.penlight.dispose()
    this.diffusion.dispose()
    this.renderer.dispose()
  }
}
