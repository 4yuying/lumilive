import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { spotlights } from './spotlights'
import { audienceLight, houseBeams, houseUniforms } from './house-beams'
import { stageApron } from './apron'
import type { ShowLights } from './cues'
import type { DebutBackdrop } from './debut-lights'
import { studioScenery, studioSpeaker, cabinetWidth, cabinetHeight, speakerFoot } from './studio'
import { sessionStage } from './session-stage'
import type { StudioTheme } from './player'

/** Procedural light maps for the rig. No imagery is taken from the player. */
function map(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const page = document.createElement('canvas')
  page.width = width
  page.height = height
  paint(page.getContext('2d')!)
  const result = new T.CanvasTexture(page)
  result.colorSpace = T.SRGBColorSpace
  return result
}

function haloTexture() {
  return map(256, 256, (c) => {
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    for (const [p, a] of [
      [0, 1],
      [0.025, 0.96],
      [0.06, 0.68],
      [0.12, 0.41],
      [0.21, 0.21],
      [0.37, 0.09],
      [0.7, 0.022],
      [1, 0],
    ]) {
      g.addColorStop(p, 'rgba(255,255,255,' + a + ')')
    }
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
  })
}

// The little LED lenses inside each moving head are drawn just once.
function lensTexture() {
  return map(128, 128, (c) => {
    c.translate(64, 64)
    c.fillStyle = '#14205d'
    c.beginPath()
    c.arc(0, 0, 64, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = 'white'
    for (let row = -2; row <= 2; row++) {
      for (let n = 0; n < 5 - Math.abs(row); n++) {
        c.beginPath()
        c.arc((n - 2 + Math.abs(row) * 0.5) * 24, row * 21, 10.5, 0, Math.PI * 2)
        c.fill()
      }
    }
  })
}

function hazeTexture() {
  return map(512, 512, (c) => {
    const g = c.createRadialGradient(256, 256, 0, 256, 256, 250)
    g.addColorStop(0, 'white')
    g.addColorStop(0.44, 'rgba(255,255,255,.47)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, 512, 512)
  })
}

function wingTexture() {
  return map(512, 1440, (c) => {
    const glow = (x: number, y: number, r: number, color: string) => {
      const g = c.createRadialGradient(x, y, 0, x, y, r)
      g.addColorStop(0, color)
      g.addColorStop(1, 'transparent')
      c.fillStyle = g
      c.fillRect(x - r, y - r, 2 * r, 2 * r)
    }
    c.fillStyle = '#040527'
    c.fillRect(0, 0, 512, 1440)
    glow(130, 1350, 780, '#4033fa')
    glow(520, 310, 600, '#1248ce')
    glow(240, 665, 330, '#875bff')
    glow(80, 90, 350, '#2416b5')
    for (let j = 0; j < 2; j++) {
      c.lineWidth = 2
      for (let i = 0; i < 42; i++) {
        c.strokeStyle = 'rgba(117,198,255,' + 0.38 * Math.pow(Math.sin(i * 0.086), 4) + ')'
        c.beginPath()
        c.moveTo(-40, 1170 - i * 4 - j * 848)
        c.bezierCurveTo(225, 850 + i * 4 - j * 700, 330, 1230 - i * 8 - j * 660, 554, 680 - i * 5 - j * 720)
        c.stroke()
      }
    }
    for (let i = 0; i < 1200; i++) {
      const x = Math.random() * 512,
        y = Math.random() * 1440,
        r = Math.random() ** 7 * 3 + 0.85
      c.fillStyle = 'rgba(202,228,255,' + Math.random() + ')'
      c.beginPath()
      c.arc(x, y, r, 0, 7)
      c.fill()
    }
    const sparkle = (x: number, y: number, r: number) => {
      c.save()
      c.translate(x, y)
      c.scale(r * 0.73, r)
      c.beginPath()
      c.moveTo(0, -1)
      c.quadraticCurveTo(0.07, -0.09, 1, 0)
      c.quadraticCurveTo(0.07, 0.09, 0, 1)
      c.quadraticCurveTo(-0.07, 0.09, -1, 0)
      c.quadraticCurveTo(-0.07, -0.09, 0, -1)
      c.fillStyle = '#f0fdff'
      c.fill()
      c.restore()
    }
    for (const [x, y, r] of [
      [64, 358, 33],
      [398, 228, 26],
      [162, 1134, 41],
      [431, 940, 20],
      [226, 274, 12],
      [73, 963, 13],
      [140, 502, 44],
      [377, 805, 60],
      [426, 453, 27],
    ]) {
      glow(x, y, r * 2.4, '#80abff')
      sparkle(x, y, r)
    }
    c.save()
    c.translate(250, 646)
    c.rotate(0.17)
    c.shadowColor = '#8ec7ff'
    c.shadowBlur = 20
    c.strokeStyle = '#b5eaff'
    c.lineWidth = 6
    c.beginPath()
    c.ellipse(0, 0, 213, 49, -0.65, 0, Math.PI * 2)
    c.stroke()
    sparkle(0, 0, 205)
    c.restore()
    c.fillStyle = 'rgba(0,3,30,.32)'
    for (let i = 0; i < 1440; i += 5) c.fillRect(0, i, 512, 1.6)
    for (let i = 0; i < 512; i += 5) c.fillRect(i, 0, 1.4, 1440)
  })
}

// The debut alternates between a dark LED wall and a quilted pastel set.
// Draw neutral highlights so the four lamp banks can tint them independently.
function debutWing(style: DebutBackdrop) {
  return map(384, 992, (c) => {
    const soft = style === 'pastel'
    const wall = c.createLinearGradient(0, 0, 0, 992)
    wall.addColorStop(0, soft ? '#f5efff' : '#060613')
    wall.addColorStop(0.5, soft ? '#b6b4d1' : '#222246')
    wall.addColorStop(1, soft ? '#968bb7' : '#040415')
    c.fillStyle = wall
    c.fillRect(0, 0, 384, 992)
    if (soft) {
      for (let row = 0; row <= 10; row++) {
        for (let x = (row % 2) * 96; x <= 384; x += 192) {
          const y = row * 100
          const face = c.createLinearGradient(x, y - 100, x, y + 100)
          face.addColorStop(0, '#ffffffad')
          face.addColorStop(0.45, '#ffffff50')
          face.addColorStop(1, '#28214547')
          c.fillStyle = face
          c.fill(new Path2D(`M${x} ${y - 98}l94 98 -94 98 -94 -98Z`))
          c.fillStyle = '#ffffff'
          c.beginPath()
          c.arc(x, y - 100, 5, 0, Math.PI * 2)
          c.fill()
        }
      }
      return
    }
    c.shadowColor = '#969eff'
    c.shadowBlur = 10
    for (let y = 10; y < 992; y += 20) {
      for (let x = 12; x < 384; x += 20) {
        const peak = Math.pow(0.5 + 0.5 * Math.cos(y / 66 + x / 160), 6)
        c.fillStyle = `rgba(223,231,255,${0.12 + 0.74 * peak})`
        c.beginPath()
        c.arc(x, y, 3 + 2 * peak, 0, 2 * Math.PI)
        c.fill()
      }
    }
    c.lineJoin = 'round'
    for (const width of [16, 5]) {
      c.strokeStyle = width === 5 ? '#ffffff' : '#adacff50'
      c.lineWidth = width
      c.shadowBlur = width * 2
      c.stroke(new Path2D('M-12 375L118 505 248 375 118 245 -12 375 M136 487L258 609 380 487 258 365 136 487 M262 605L414 757 M215 158L256 199 297 158 256 117Z M67 704L118 755 169 704 118 653Z'))
    }
  })
}

// All lengths are metres. +Z faces the audience. The 16 x 9 screen spans y = 0..9.
export function createStage(lights: ShowLights) {
  const venue = new T.Group()
  const root = new T.Group()
  const studioSet = new T.Group()
  venue.add(root, studioSet)
  const plane = new T.PlaneGeometry()
  const halo = haloTexture(),
    haze = hazeTexture(),
    lens = lensTexture()
  const bars: { matrix: T.Matrix4; color: T.Color }[] = []
  const dummy = new T.Object3D()
  const axis = new T.Vector3(0, 1, 0)
  function block(x: number, y: number, z: number, w: number, h: number, d: number, color: number, angle = 0) {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, angle)
    dummy.scale.set(w, h, d)
    dummy.updateMatrix()
    bars.push({ matrix: dummy.matrix.clone(), color: new T.Color(color) })
  }
  type Point = [number, number, number]
  function rod(a: Point, b: Point, size: number, color: number) {
    const from = new T.Vector3(...a),
      to = new T.Vector3(...b)
    dummy.position.lerpVectors(from, to, 0.5)
    dummy.scale.set(size, from.distanceTo(to), size)
    dummy.quaternion.setFromUnitVectors(axis, to.sub(from).normalize())
    dummy.updateMatrix()
    bars.push({ matrix: dummy.matrix.clone(), color: new T.Color(color) })
  }
  function truss(a: Point, b: Point, w: number, steps: number) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy)
    const pt = (idx: number, side: number, z: number): Point => [
      a[0] + (idx * dx) / steps - ((side * w * dy) / l) * 0.5,
      a[1] + (idx * dy) / steps + ((side * w * dx) / l) * 0.5,
      a[2] + (idx * (b[2] - a[2])) / steps + z * w * 0.5,
    ]
    for (const side of [-1, 1]) {
      for (const z of [-1, 1]) rod(pt(0, side, z), pt(steps, side, z), w * 0.09, z > 0 ? 0x222955 : 0x0d122e)
      for (let i = 0; i < steps; i++) {
        rod(pt(i, side, 1), pt(i + 1, -side, 1), w * 0.048, 0x242853)
        rod(pt(i, side, 1), pt(i + 1, side, -1), w * 0.065, 0x141438)
      }
    }
  }

  // Batching the atmospheric sprites keeps the hall to a handful of draw calls.
  const groups = new Map<T.Texture, { pos: Point; size: [number, number]; color: T.Color }[]>()
  function light(
    tex: T.Texture,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    color: number,
    power = 1,
  ) {
    if (!groups.has(tex)) groups.set(tex, [])
    const col = new T.Color(color).convertLinearToSRGB().multiplyScalar(power).convertSRGBToLinear()
    groups.get(tex)!.push({ pos: [x, y, z], size: [w, h], color: col })
  }
  function lamp(x: number, y: number, z: number, d: number, tint: number, strong = 1) {
    block(x, y, z - 0.098, d * 1.18, d * 1.18, 0.16, 0x090c20)
    light(lens, x, y, z, d, d, d > 0.55 ? 0x5acfff : 0xe7f5ff)
    light(halo, x, y, z + 0.02, d * 8, d * 8, tint, 0.97 * strong)
    light(halo, x, y, z + 0.04, d * 2.9, d * 2.9, 0xd7f2ff, 0.84 * strong)
    if (strong >= 1) light(halo, x, y, z + 0.05, d * 10, d * 0.19, 0xa6caff, 0.84)
  }
  const { cue, grade } = lights
  const house = houseBeams(lights)
  venue.add(house.mesh)
  const lamps = spotlights(lights)
  function beam(
    x: number,
    y: number,
    z: number,
    angle: number,
    length: number,
    width: number,
    color: number,
    strength: number,
    sway: number,
    phase: number,
    parent = root,
  ) {
    lamps.add(parent, x, y, z, angle, length, width, color, strength, sway, phase)
  }
  // Wing screens, outriggers, floor fixtures and suspended line arrays.
  const wing = wingTexture()
  const debutWings = new Map<DebutBackdrop, T.CanvasTexture>()
  const screens = new T.MeshBasicMaterial({ map: wing })
  gradeStageMaterial(screens)
  // A vertical stream exposes the black backing of the wide concert screen.
  // Continue the two LED wings in the screen plane, flush with the apron.
  const portraitPanels = new T.Group()
  const panelWidth = 8.15 - 2.5 // Backing edge to just inside the 9:16 opening.
  portraitPanels.name = 'portrait-wings'
  root.add(portraitPanels)
  for (const s of [-1, 1]) {
    const blue = 0x2451ff,
      violet = 0x7867ff,
      ice = 0x91daff
    light(haze, s * 11, 3, -5, 26, 26, 0x102a7e, 0.87)
    light(haze, s * 17, 9, -5, 20, 19, 0x3d1b84, 0.75)
    light(haze, s * 8, 1, -2, 17, 10, 0x3832da, 0.43)
    light(haze, s * 16, 1, -1, 16, 5, 0x154aff, 0.5)
    truss([s * 8.76, 0, -0.23], [s * 8.76, 9.54, -0.23], 0.51, 16)
    truss([s * 12.8, 0, -1], [s * 12.8, 10.4, -1], 0.48, 19)
    truss([s * 16.6, 0, -1], [s * 16.6, 11.2, -1], 0.7, 16)
    truss([s * 8.35, 9.35, -0.41], [s * 18, 11.4, -0.41], 0.44, 20)
    truss([s * 8.3, 8.83, 0.17], [s * 17, 11, 0.17], 0.24, 30)
    const board = new T.Mesh(plane, screens)
    board.position.set(s * 10.68, 4.39, -0.73)
    board.scale.set(3.21, 8.25, 1)
    board.rotation.y = -s * 0.22
    root.add(board)
    const panel = new T.Mesh(plane, screens)
    panel.position.set(s * (8.15 - panelWidth / 2), 4.5, 0)
    panel.scale.set(s * panelWidth, 9, 1)
    portraitPanels.add(panel)
    for (const side of [-1, 1]) {
      const x = s * (10.68 + 1.61 * side * 0.975),
        z = -0.73 + side * 0.35
      block(x, 4.39, z, 0.07, 8.35, 0.09, 0x757eff)
      block(x, 4.39, z + 0.02, 0.026, 8.35, 0.09, 0xdfedff)
      light(haze, x, 4.4, z + 0.14, 0.54, 11, 0x4560ff, 0.48)
      for (let j = 0; j < 11; j++) {
        block(s * (10.68 + side * 1.71), 0.57 + j * 0.753, z, 0.055, 0.61, 0.07, 0x86a2ff)
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = 8.76 * s,
        y = 1.2 + i * 0.914
      lamp(x, y, 0.16, i === 2 || i === 6 ? 0.58 : 0.095, i % 3 === 0 ? violet : blue, 0.78)
      if (i % 2 === 1) {
        lamp(12.8 * s, y, -0.59, 0.31, ice, 1.03)
        beam(12.8 * s, y, -0.56, -s * (1.73 - 0.19 * i), 13, 1.64, ice, 0.56, 0.23, i)
      }
    }
    for (let i = 0; i < 8; i++) {
      const x = 14.24 * s,
        y = 8.37 - i * 0.53 + (0.034 * i * i) / 5
      block(x, y, 0.6, 0.86, 0.51, 0.7, 0x040718)
      block(x, y + 0.21, 0.96, 0.84, 0.035, 0.06, 0x2e3970)
      block(x, y, 0.97, 0.72, 0.32, 0.05, 0x0b0d22)
      block(x + 0.26 * s, y - 0.1, 1, 0.047, 0.05, 0.02, 0x92a5e8)
    }
    for (let i = 0; i < 8; i++) {
      const x = s * (8.82 + i * 1.03),
        y = 9.25 + i * 0.23
      lamp(x, y, 0.53, 0.37, i % 2 ? ice : violet)
      beam(
        x,
        y,
        0.54,
        Math.PI - s * (i < 3 ? 0.12 : -0.61),
        16,
        i % 2 ? 3.5 : 1.7,
        i % 2 ? blue : violet,
        0.58,
        0.25,
        i * 0.7,
      )
    }
    for (let i = 0; i < 4; i++) {
      const x = s * (9.73 + i * 1.65)
      block(x, 0.24, 1.04, 0.62, 0.47, 0.68, 0x090b23)
      lamp(x, 0.53, 1.4, 0.42, i === 0 ? ice : blue, 1.3)
      for (let j = 0; j < 3; j++)
        beam(
          x,
          0.56,
          1.42,
          -s * (0.08 + j * 0.23),
          15 - j,
          j === 0 ? 2.4 : 0.96,
          j === 1 ? ice : blue,
          j === 0 ? 0.76 : 0.47,
          0.26,
          i * 0.66,
        )
      light(haze, x, 0.4, 1.48, 3.5, 2.85, blue, 0.36)
    }
    for (let j = 0; j < 3; j++) {
      const x = s * (8.61 + 2.55 * j)
      beam(x, 0.46, 0.86, -s * 0.34, 26, 2.25, 0x8bcfff, 0.56, 0.42, j * 1.1)
      beam(x, 0.46, 0.86, -s * 0.12, 23, 0.29, 0x84ceff, 0.57, 0.45, j * 1.1)
    }
    for (let j = 0; j < 11; j++) {
      beam(s * 15.75, 0.3, 0, s * (0.08 + j * 0.116), 19, 0.11, 0x7491ff, 0.68, 0.12, 0)
    }
    for (let i = 0; i < 12; i++) {
      const x = s * (16.1 + i * 0.6)
      for (let j = 0; j < 4; j++) {
        const y = j * 1.38 + 0.57
        block(x, y, -1, 0.62, 0.058, 0.12, j % 2 ? 0x6753fc : 0x439bff)
        for (let k = 0; k < 3; k++) {
          light(halo, x + k * 0.18, y + 0.54 + Math.random() * 0.45, -1, 0.22, 0.33, 0x8565ff, 0.95)
        }
      }
    }
  }
  // Main ceiling grid. Some nearer trusses move more visibly in parallax.
  for (let j = 0; j < 4; j++) {
    const y = 10.11 + j * 1.95
    truss([-20, y, j * 1.35 - 0.4], [20, y, j * 1.35 - 0.4], 0.43, 68)
    for (let i = -9; i <= 9; i++) {
      const x = i * 1.63
      if (j === 0 && (Math.abs(i) > 5 || i % 2 === 0)) continue
      lamp(x, y - 0.31, j * 1.35 + 0.06, 0.22, j % 2 ? 0x835aff : 0x597dff, 1.18)
      if (j === 0) {
        light(halo, x, y - 0.31, 0.15, 4.9, 4.9, 0x324dfe, 0.51)
        beam(x, y - 0.27, 0.17, Math.PI + x * 0.035, 10, 1.7, 0x728aff, 0.76, 0.53, 1)
      }
    }
  }
  for (let i = -7; i <= 7; i++) {
    truss([i * 2.86, 10.04, -2], [i * 2.86, 16.5, 9], 0.31, 23)
    for (let j = 0; j < 6; j++) {
      const x = i * 2.86
      block(x, 10.8 + j * 0.82, 1.4 * j, 0.055, 0.15, 1.2, 0x647dff)
    }
  }

  block(0, 4.5, -0.17, 16.3, 9.18, 0.23, 0x040416)
  const apron = stageApron(cue, house.uniforms)
  apron.mesh.name = 'stage-apron'
  venue.add(apron.mesh)
  for (let j = -40; j <= 40; j++) {
    const x = j * 0.52
    if (Math.abs(j) > 12 && Math.abs(j) % 8 < 5) {
      block(x, 0.012, 2.72, 0.43, 0.055, 0.073, 0xbce9ff)
      light(halo, x, 0.03, 2.81, 1.44, 0.56, 0x6d90ff, 0.92)
    }
    if (Math.abs(j) > 12 && j % 3 === 0) {
      block(x, 0.18, 2.27, 0.8, 0.36, 0.48, 0x050620)
      lamp(x, 0.22, 2.56, 0.26, 0x73baff, 1.1)
    }
  }
  for (let i = -10; i <= 10; i++) {
    const x = i * 0.84
    light(haze, x, 0.022, 1.32, 0.68, 0.17, 0x3e4ff6, 0.4)
    block(x, 0, 1.34, 0.014, 0.004, 2.6, 0x3e4581)
    if (i % 2 === 0) {
      lamp(x, 0.018, 0.24, 0.107, 0x6c8dff)
      light(halo, x, 0, 1.5, 0.38, 0.48, 0x458df7, 0.47)
    }
  }

  const shells = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), bars.length)
  gradeStageMaterial(shells.material)
  bars.forEach(({ matrix, color }, i) => {
    shells.setMatrixAt(i, matrix)
    shells.setColorAt(i, color)
  })
  root.add(shells)
  for (const [texture, items] of groups) {
    const group = new T.InstancedMesh(
      plane,
      new T.MeshBasicMaterial({
        map: texture,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
      items.length,
    )
    dummy.rotation.set(0, 0, 0)
    items.forEach(({ pos, size, color }, i) => {
      dummy.position.set(...pos)
      dummy.scale.set(...size, 1)
      dummy.updateMatrix()
      group.setMatrixAt(i, dummy.matrix)
      group.setColorAt(i, color)
    })
    gradeStageMaterial(group.material)
    root.add(group)
  }
  // The ceiling is particularly prominent above a 16:9 show on an
  // upright phone. The same fan opens into the rafters on wider displays.
  for (const side of [-1, 1]) {
    for (const [x, y] of [
      [1.63, 9.8],
      [4.89, 9.8],
      [8.15, 9.8],
    ]) {
      const origin = side * x
      for (let j = -1; j <= 1; j++) {
        beam(
          origin,
          y,
          0.15,
          side * (0.46 + j * 0.31),
          14,
          1.5,
          j ? 0x695dff : 0x639fff,
          0.93,
          0.25 * side,
          x,
          root,
        )
        beam(origin, y, 0.15, side * (0.46 + j * 0.31), 13, 0.14, 0x9ddaff, 0.67, 0.25 * side, x, root)
      }
    }
  }
  // Grade built-in materials in the same display space as the stage shaders.
  function gradeStageMaterial(mat: T.MeshBasicMaterial | T.MeshLambertMaterial, tint = grade) {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.grade = { value: tint }
      shader.uniforms.zones = { value: lights.zones }
      const positionVarying = 'varying vec2 fixture;\n'
      shader.vertexShader =
        positionVarying +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          `
        #include <project_vertex>
        vec4 lampPos=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          lampPos=instanceMatrix*lampPos;
        #endif
        fixture=(modelMatrix*lampPos).xy;
      `,
        )
      const chunk = '#include <colorspace_fragment>'
      shader.fragmentShader =
        positionVarying +
        spatialLight +
        'uniform mat3 grade;\n' +
        shader.fragmentShader.replace(
          chunk,
          chunk +
            '\n gl_FragColor.rgb = max(vec3(0.), rigLight(gl_FragColor.rgb, grade * gl_FragColor.rgb, fixture));',
        )
    }
  }
  lamps.build()
  // Slow airborne sparkle catches the light above the audience.
  const dust = new T.BufferGeometry()
  const xyz = new Float32Array(4600 * 3)
  for (let i = 0; i < xyz.length; i += 3) {
    xyz[i] = (Math.random() - 0.5) * 46
    xyz[i + 1] = Math.random() * 19 - 1
    xyz[i + 2] = Math.random() * 16 - 1
    if (i >= 2200 * 3) {
      xyz[i] *= 0.55
      xyz[i + 1] *= 0.43
    }
  }
  dust.setAttribute('position', new T.BufferAttribute(xyz, 3))
  const flakes = new T.Points(
    dust,
    new T.PointsMaterial({
      size: 0.071,
      map: haze,
      opacity: 0.7,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      color: 0xbde2ff,
    }),
  )
  flakes.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, house.uniforms)
    shader.vertexShader =
      houseUniforms +
      audienceLight +
      'varying float lit;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        lit=gl_VertexID<2200 ? .62 : 0.;
        lit+=2.8*illumination((modelMatrix*vec4(transformed,1.)).xyz);`,
      )
    shader.fragmentShader =
      'uniform mat3 grade; varying float lit;\n' +
      shader.fragmentShader.replace(
        '#include <colorspace_fragment>',
        `#include <colorspace_fragment>
        gl_FragColor.rgb=max(vec3(0.),grade*gl_FragColor.rgb);
        gl_FragColor.a*=lit;`,
      )
  }
  venue.add(flakes)
  let studioWall: ReturnType<typeof studioScenery> | undefined
  const cabinets: { cabinet: T.Group; wing: T.Group }[] = []
  const innerSet = new T.Group()
  function buildStudio(rose: boolean) {
    studioWall = studioScenery(lights, rose)
    studioSet.add(studioWall.scenery, innerSet)
    for (const s of [-1, 1]) {
      for (const [x, angle] of [
        [3.7, 0.05],
        [5.8, 0.08],
        [6.36, 0.62],
      ]) {
        beam(s * x, 1.65, 0.52, s * angle, 12, 0.24, 0x97fdff, 1.1, 0.13, x, innerSet)
        beam(s * x, 1.65, 0.52, s * angle, 12, 0.9, 0x81deff, 0.7, 0.13, x, innerSet)
      }
    }
    const grille = studioSpeaker(studioWall.motion, studioWall.cabinetGrade, studioWall.nativePalette)
    const key = new T.DirectionalLight(0xfffaff, 2.5)
    key.position.set(-0.25, 1, 1)
    studioSet.add(key, new T.HemisphereLight(0xe9e7ff, 0x8883dd, 1.3))
    for (const sign of [-1, 1]) {
      for (const x of [3.24, 5.41, 8.87]) {
        for (let j = -1; j <= 1; j++) {
          const angle = sign * (0.48 + 0.32 * j)
          beam(
            x * sign,
            9.58,
            0.27,
            angle,
            15,
            1.44,
            j ? 0x7847ff : 0x1abfff,
            0.59,
            sign * 0.31,
            x,
            studioSet,
          )
          beam(x * sign, 9.58, 0.27, angle, 15, 0.1, 0x9bdfff, 0.64, sign * 0.31, x, studioSet)
        }
      }
      const cabinet = new T.Group()
      const box = new T.Mesh(
        new RoundedBoxGeometry(cabinetWidth, cabinetHeight, 0.78, 3, 0.109),
        new T.MeshLambertMaterial({ color: 0xfafaff }),
      )
      const front = new T.Mesh(new T.PlaneGeometry(cabinetWidth - 0.15, cabinetHeight - 0.15), grille)
      front.position.z = 0.4
      const base = new T.Mesh(
        new RoundedBoxGeometry(cabinetWidth * 0.94, 0.11, 0.7, 2, 0.045),
        new T.MeshBasicMaterial({ color: 0x999bc1 }),
      )
      base.position.y = -cabinetHeight / 2
      const shadow = new T.Mesh(
        plane,
        new T.MeshBasicMaterial({
          map: haze,
          color: 0x3a297e,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        }),
      )
      shadow.position.set(0, -cabinetHeight / 2 - 0.04, -0.1)
      shadow.scale.set(4.9, 0.53, 1)
      // The grille already applies the grade in its own shader.
      for (const mat of [box.material, base.material, shadow.material])
        gradeStageMaterial(mat, studioWall.cabinetGrade)
      cabinet.add(box, front, base, shadow)
      const wing = cabinet.clone()
      const side = sign < 0 ? 'left' : 'right'
      cabinet.name = 'speaker-inner-' + side
      wing.name = 'speaker-outer-' + side
      cabinets.push({ cabinet, wing })
      innerSet.add(cabinet)
      studioSet.add(wing)
      for (const [x, y, size] of [
        [9.57, 1.86, 2.2],
        [11.9, 1.44, 2.6],
        [14.2, 1.04, 2.4],
        [8.54, 8.6, 3.6],
      ]) {
        const flare = new T.Mesh(
          plane,
          new T.MeshBasicMaterial({
            map: halo,
            transparent: true,
            blending: T.AdditiveBlending,
            depthWrite: false,
            color: 0xe9ebff,
          }),
        )
        gradeStageMaterial(flare.material)
        flare.position.set(sign * x, y, 1.34)
        flare.scale.setScalar(size)
        studioSet.add(flare)
      }
      for (const [x, y, angle] of [
        [9.57, 1.86, -0.47],
        [11.9, 1.44, 0.42],
        [14.2, 1.04, 0.12],
        [17, 1.04, 0.6],
        [18.6, 1.4, 0.18],
      ]) {
        beam(x * sign, y, 1.38, sign * angle, 21, 1.2, 0x9ae9ff, 0.92, 0.24, x, studioSet)
        beam(x * sign, y, 1.38, sign * angle, 18, 0.33, 0xcef7ff, 1.12, 0.24, x, studioSet)
      }
      for (const [x, y, angle] of [
        [7.8, 9.54, 0.81],
        [11.23, 9.38, -0.23],
        [13.21, 9.32, -0.65],
        [16.3, 9.26, -0.78],
      ]) {
        beam(x * sign, y, 1.25, Math.PI + sign * angle, 21, 2.5, 0xffafff, 0.83, 0.24, x, studioSet)
        beam(x * sign, y, 1.25, Math.PI + sign * angle, 17, 0.37, 0xffeeff, 1.08, 0.24, x, studioSet)
      }
    }
    lamps.build()
  }
  // Place each grille in the same projected coordinates as the player.
  // Compensate for depth at the face of the cabinet, not its centre, so
  // a change of seat keeps the two pairs mirrored along the runway.
  function seatCabinet(group: T.Group, eye: T.Vector3, x: number, foot: number, size: number, angle: number) {
    const depth = size * 0.49
    const q = depth / eye.z
    const scale = size * (1 - q)
    const yaw = -Math.sign(x) * angle
    const faceOffset = 0.4 * scale * 0.5
    group.visible = size > 0
    group.rotation.y = yaw
    group.scale.set(scale, scale, scale * 0.5)
    group.position.set(
      x + (eye.x - x) * q - Math.sin(yaw) * faceOffset,
      foot + (eye.y / venue.scale.y - foot) * q + cabinetHeight * 0.5 * scale,
      depth - Math.cos(yaw) * faceOffset,
    )
  }
  function fitSpeakers(limit: number, screenEdge: number, eye: T.Vector3, portrait: boolean) {
    studioWall?.setPortrait(portrait)
    innerSet.visible = portrait
    const room = Math.max(0, limit - screenEdge)
    // The portrait shot has no full cabinets of its own. Each wing gets
    // one slightly smaller rear speaker and a larger front speaker. Cap
    // the gap on wide screens, preserving the light wall in the middle.
    const span = Math.min(room, 11.4)
    const outer = Math.min(0.84, (span * 0.425) / cabinetWidth)
    const inner = outer * 0.87
    const spare = span - (outer + inner) * cabinetWidth
    const innerX = screenEdge + spare * 0.44 + inner * cabinetWidth * 0.5
    const outerX = screenEdge + span - spare * 0.3 - outer * cabinetWidth * 0.5
    for (const [i, { cabinet, wing }] of cabinets.entries()) {
      const sign = i === 0 ? -1 : 1
      if (portrait) {
        const foot = speakerFoot(-1)
        seatCabinet(cabinet, eye, sign * innerX, foot + 0.095 * inner, inner, 0.07)
        seatCabinet(wing, eye, sign * outerX, foot, outer, 0.12)
      } else {
        // A full-width studio recording already contains its inner pair.
        const size = Math.min(0.84, room / 3.21)
        seatCabinet(
          wing,
          eye,
          sign * Math.min(12.5, screenEdge + room * 0.5),
          speakerFoot(sign, studioWall?.rose.value),
          size,
          0.08 + 0.14 * T.MathUtils.smoothstep(room, 3.6, 6),
        )
      }
    }
  }
  const sessions = new Map<'night' | 'lilac', T.Group>()
  function update(
    studio: boolean,
    reduced: boolean,
    portrait: boolean,
    mobile: boolean,
    theme?: StudioTheme,
    terraces = false,
  ) {
    const separate = theme === 'night' || theme === 'lilac'
    if (separate && !sessions.has(theme)) {
      const set = sessionStage(theme, lights)
      sessions.set(theme, set)
      venue.add(set)
    }
    for (const [name, set] of sessions) set.visible = theme === name
    if (studio && !separate && !studioSet.children.length) buildStudio(theme === 'rose')
    studioSet.visible = studio && !separate
    root.visible = !studio
    portraitPanels.visible = portrait
    const style = lights.backdrop
    if (style && !debutWings.has(style)) debutWings.set(style, debutWing(style))
    screens.map = style ? debutWings.get(style)! : wing
    apron.mesh.visible = !terraces
    apron.studio.value = studio && theme !== 'night' ? 1 : 0
    apron.softenFloor.value = mobile && portrait
    const { x: q, y: beat, z: boost, w: level } = cue
    house.update(studio, reduced, venue.scale.y)
    if (studioSet.visible && studioWall) {
      studioWall.updatePalette(theme === 'rose', terraces)
      studioWall.motion.value.set(q, beat * Math.PI, level, lights.calm)
    }
    const pulse = reduced ? 0.35 : Math.pow(0.5 + 0.5 * Math.cos(beat * Math.PI * 2), 3)
    screens.color.setScalar(0.53 + 0.14 * pulse + 0.22 * boost)
    flakes.rotation.y = Math.sin(q * 0.08) * 0.057
    flakes.position.y = 0.47 * Math.sin(q * 0.32)
  }
  return { root: venue, update, fitSpeakers, house }
}
