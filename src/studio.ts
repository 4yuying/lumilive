import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import { houseColor } from './penlight-colors'
import { penlightWave } from './penlight-wave'
import type { ShowLights } from './cues'

// Screen-plane heights, measured down from the top of the 16 × 9 m shot.
// The camera sees the two ends of the stage at slightly different angles.
const leftDeck = [573, 613, 744, 784]
const rightDeck = [566, 609, 742, 788]
const roseRightDeck = [571, 614, 742, 790]
// The full portrait set faces the centre of the viewing area.
const portraitDeck = [566, 609, 854, 900]
const deckAt = (side: number, rose: boolean) =>
  side < 0 ? leftDeck : rose ? roseRightDeck : rightDeck
export const speakerFoot = (side: number, rose = false) => 9 - (deckAt(side, rose)[0] + 8) / 100

// Original, mirrored scenery for the fixed camera in 残響散歌. The origin
// is the upper centre of the 16 m wide picture. Units below are centimetres.
function studioBackdrop(rose: boolean) {
  const page = document.createElement('canvas')
  // The blue set repeats one wing. The rose set has six different ribbons
  // across the centre, so keep both halves in the same texture for that set.
  page.width = rose ? 2880 : 1800
  page.height = 1800
  const c = page.getContext('2d')!
  c.scale(rose ? 0.6 : 0.75, 0.75)
  c.translate(rose ? 2400 : 0, 930)
  const gradient = (stops: [number, string][]) => {
    const g = c.createLinearGradient(0, -930, 0, 1470)
    for (const [y, tone] of stops) g.addColorStop((y + 930) / 2400, tone)
    return g
  }
  function glow(x: number, y: number, r: number, color: string) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function line(x: number, y: number, x2: number, y2: number, w: number, color: string, blur = 0) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x2, y2)
    c.lineWidth = w
    c.strokeStyle = color
    c.shadowBlur = blur
    c.shadowColor = color
    c.stroke()
    c.shadowBlur = 0
  }
  function diamond(x: number, y: number, r: number, color: string) {
    c.save()
    c.translate(x, y)
    c.rotate(0.785)
    c.lineWidth = 4
    c.strokeStyle = color
    c.shadowColor = color
    c.shadowBlur = 12
    c.strokeRect(-r / 2, -r / 2, r, r)
    c.restore()
  }
  function lamp(x: number, y: number, r: number) {
    glow(x, y, r * 5, '#ecc4ffb0')
    glow(x, y, r * 2, '#ffffff')
    line(x - r * 1.8, y, x + r * 1.8, y, 3, '#ffffffd9', 9)
    line(x, y - r * 2.8, x, y + r * 2.8, 4, '#ffffffd9', 9)
    c.fillStyle = 'white'
    c.beginPath()
    c.arc(x, y, r * 0.43, 0, Math.PI * 2)
    c.fill()
  }
  c.fillStyle = gradient(
    rose
      ? [
          [-930, '#100c24'],
          [-420, '#23152f'],
          [-160, '#44172d'],
          [-28, '#48142e'],
          [0, '#471329'],
          [91, '#6436a8'],
          [173, '#ae4ac4'],
          [260, '#ac47cf'],
          [376, '#c836c6'],
          [480, '#dc279f'],
          [545, '#eb297e'],
          [570, '#ec3577'],
          [608, '#231444'],
          [647, '#26154f'],
          [742, '#38206c'],
          [790, '#221453'],
          [864, '#372397'],
          [903, '#342095'],
          [1040, '#211145'],
          [1240, '#0e0d30'],
          [1470, '#05061a'],
        ]
      : [
          [-930, '#080b24'],
          [-420, '#20206a'],
          [-160, '#3a349d'],
          [-18, '#4939ad'],
          [0, '#413198'],
          [101, '#974edd'],
          [218, '#835be0'],
          [375, '#919aeb'],
          [480, '#98c8f8'],
          [554, '#ace2ff'],
          [589, '#fffbfa'],
          [609, '#5858a3'],
          [632, '#434da3'],
          [749, '#5263b6'],
          [805, '#282e69'],
          [896, '#3855a2'],
          [933, '#353e8a'],
          [1060, '#171845'],
          [1240, '#0e0d30'],
          [1470, '#05061a'],
        ],
  )
  c.fillRect(0, -930, 2400, 2400)
  glow(935, 111, 187, rose ? '#cd24824d' : '#f472ff99')
  glow(1600, 294, 440, '#bcafff')
  glow(1050, 421, 334, rose ? '#ef66cf27' : '#dffaff70')
  // Overhead lighting grid recedes toward the singer. The luminous ribbons
  // pick up the angles and spacing of the diamonds along the top of the shot.
  for (let row = 0; row < 6; row++) {
    const y = -87 - row * 151
    for (const d of [0, -44]) line(0, y + d, 2400, y + d, 8, rose ? '#381632bb' : '#221853bb')
    for (let x = 0; x < 2400; x += 50)
      line(x, y - (x % 100 ? 44 : 0), x + 50, y - (x % 100 ? 0 : 44), 4, rose ? '#542340' : '#332286')
  }
  // Continue the six ceiling strips from the top edge. Project the
  // corners toward the same vanishing point as the fixed-camera shot.
  function ribbon(x: number, width: number, phase: number, end: number, rings = false, slope = x / 540) {
    const project = (u: number, y: number) => x + slope * y + u * (1 + y / 540)
    const half = width / 2
    c.beginPath()
    c.moveTo(project(-half, -300), -300)
    c.lineTo(project(half, -300), -300)
    c.lineTo(project(half, end), end)
    c.lineTo(project(-half, end), end)
    c.closePath()
    c.fillStyle = gradient(
      rose
        ? [
            [-300, '#621438'],
            [-110, '#961f45'],
            [0, '#d4255d'],
            [110, '#d13b68'],
          ]
        : [
            [-300, '#302a91'],
            [-115, '#5e43ca'],
            [0, '#6c53dd'],
            [110, '#ba39ec'],
          ],
    )
    c.fill()
    c.save()
    c.clip()
    c.lineWidth = 2.25
    c.strokeStyle = rose ? '#cae1ff' : '#70ecff'
    c.shadowBlur = rose ? 3 : 6
    c.shadowColor = rose ? '#ffb2c5' : '#53dcff'
    let first = phase
    const period = rose && rings ? 22 : 30
    while (first < end) first = (first + period) / (1 - period / 540)
    for (let y = first; y > -316;) {
      const h = 15 * (1 + y / 540)
      const r = width * 0.29
      c.beginPath()
      if (rings) {
        const size = 1 + y / 540
        c.ellipse(project(0, y), y, 29 * size, 9 * size, Math.sign(x) * 0.21, 0, Math.PI * 2)
        c.stroke()
        y -= rose ? period * size : 1.45 * h
        continue
      }
      c.moveTo(project(0, y + h), y + h)
      c.lineTo(project(-r, y), y)
      c.lineTo(project(0, y - h), y - h)
      c.lineTo(project(r, y), y)
      c.closePath()
      c.stroke()
      y -= 2 * h
    }
    c.restore()
    for (const dx of [-half, half]) line(project(dx, -300), -300, project(dx, end), end, 2.5, '#c7aaff99', 8)
  }
  if (!rose) {
    ribbon(99, 94, 6, 110)
    ribbon(250, 108, 5, 110, true)
    ribbon(433, 124, 7, 79)
  }
  ribbon(922, 115, 0, 1)
  ribbon(1350, 122, 0, 1)
  ribbon(1830, 150, 0, 1)
  for (const y of [-78, -370, -679]) {
    for (let x = 68; x < 2400; x += 171) lamp(x, y, rose ? 10 : 19)
  }
  for (const x of [324, 541, 887, 1410, 1822]) {
    const y = x < 800 ? -58 : 5
    line(x * 0.89, -540, x, y, 32, rose ? '#ffd4d877' : '#99ddffb0', 27)
    line(x * 0.89, -540, x, y, 14, rose ? '#fff9e3ae' : '#cffdffed', 10)
    if (x < 800) lamp(x, y, rose ? 7 : 13)
  }
  if (!rose) {
    glow(0, 2, 155, '#9abbff9c')
    glow(116, -3, 106, '#627bff94')
    glow(267, 1, 86, '#56beff70')
    glow(433, 0, 115, '#1660ffad')
  }
  for (let i = 0; i < 170; i++) {
    const x = (i * 131.9) % 2400,
      y = -900 + ((i * 223.15) % 1450)
    if (i % 5 === 0) lamp(x, y, 4 + (i % 13))
    else glow(x, y, 3 + (i % 8), '#ffffff')
  }
  for (const [x, y, r] of [
    [868, 118, 42],
    [982, 237, 72],
    [1522, 120, 85],
    [1588, 260, 44],
    [891, 424, 34],
    [1790, 166, 72],
    [1720, 360, 48],
  ]) {
    diamond(x, y, r, '#fff3fe')
  }
  // Continue the set through the area normally covered by the 16:9 player.
  // The two broadcasts share this artwork, including the join at x = 800.
  c.save()
  c.beginPath()
  c.rect(0, -76, 800, 646)
  c.clip()
  const sky = c.createLinearGradient(0, 0, 0, 562)
  sky.addColorStop(0, '#344eb700')
  sky.addColorStop(0.08, '#243896')
  sky.addColorStop(0.22, '#150f65')
  sky.addColorStop(0.28, '#5a20e6')
  sky.addColorStop(0.54, '#907bfc')
  sky.addColorStop(0.93, '#aaedff')
  sky.addColorStop(1, '#baeaff')
  c.save()
  c.beginPath()
  c.moveTo(205, 137)
  c.lineTo(259, 110)
  c.lineTo(459, 0)
  c.lineTo(800, 0)
  c.lineTo(800, 567)
  c.lineTo(205, 567)
  c.closePath()
  c.clip()
  c.fillStyle = sky
  c.fillRect(0, 0, 400, 570)
  // Blend back into the side walls without a second hard vertical seam.
  for (let x = 400; x < 800; x += 4) {
    c.globalAlpha = 1 - T.MathUtils.smoothstep(x, 400, 800)
    c.fillRect(x, 0, 4, 570)
  }
  c.restore()
  // Cross bracing and spotlights between the ceiling and the video wall.
  glow(236, 86, 81, '#526fc8c0')
  glow(232, 59, 54, '#bcefff92')
  const beamY = (v: number) => 80 - Math.max(0, v - 327) * 0.49
  for (const y of [80, 110]) {
    line(0, y, 327, y, 3.5, '#b7bdeaab', 2)
    line(327, y, 689, y - 178, 3.5, '#9794d9a6', 2)
  }
  for (let i = 0; i < 21; i++) {
    const x = i * 32
    line(x, beamY(x) + (i % 2) * 30, x + 32, beamY(x + 32) + (1 - (i % 2)) * 30, 3, '#aaa8deae')
  }
  for (const [x, y] of [
    [168, 72],
    [316, 64],
    [475, 38],
    [651, 16],
  ])
    lamp(x, y, 14)
  for (const [x, y, r] of [
    [492, 161, 52],
    [647, 217, 78],
    [563, 339, 42],
    [745, 378, 68],
    [451, 454, 37],
  ]) {
    glow(x, y, r * 1.7, '#e7bbff53')
    diamond(x, y, r, '#e8f4ffcb')
  }
  for (let i = 0; i < 92; i++) {
    const x = 248 + ((i * 79.1) % 534)
    const y = 30 + ((i * 113.3) % 510)
    glow(x, y, 2 + (i % 6), '#f8faff')
  }
  c.restore()
  // Sweeping LED rails, catwalks, and two tiers of distant spectators.
  for (const offset of [0, 42]) {
    c.beginPath()
    c.moveTo(228, 164 + offset)
    c.bezierCurveTo(458, 148 + offset, 642, 112 + offset, 798, 65 + offset)
    c.bezierCurveTo(1130, -144 + offset, 1324, -42 + offset, 2400, 310 + offset)
    c.lineWidth = offset ? 5 : 12
    c.strokeStyle = '#fff5ffb5'
    c.shadowColor = '#ffffff'
    c.shadowBlur = 19
    c.stroke()
    c.shadowBlur = 0
  }
  for (let i = 0; i < 12; i++) lamp(936 + i * 126, -5 + 2.35 * i * i, 23)
  // Keep the blue wash behind the white decks, especially at the seam.
  glow(804, 681, 152, rose ? '#61189923' : '#73bbff56')
  glow(798, 526, 88, rose ? '#ff64b621' : '#86d4ff90')
  // The two catwalks narrow as they turn away from the camera.
  function platform(top: number, bottom: number, outerTop: number, outerBottom: number) {
    const outline = new Path2D()
    // Leave a little extra texture under the iframe for mipmap filtering.
    const inner = 0
    outline.moveTo(inner, top)
    outline.lineTo(800, top)
    outline.quadraticCurveTo(881, outerTop, 987, outerTop)
    outline.lineTo(2400, outerTop)
    outline.lineTo(2400, outerBottom)
    outline.lineTo(987, outerBottom)
    outline.quadraticCurveTo(881, outerBottom, 800, bottom)
    outline.lineTo(inner, bottom)
    outline.closePath()
    c.fillStyle = gradient([
      [top - 1, '#f6f8ff'],
      [(top + bottom) / 2, '#fffefe'],
      [bottom, '#f2f4fb'],
    ])
    c.fill(outline)
    c.save()
    c.clip(outline)
    if (top > 700) {
      // A shallow checker pattern follows the perspective of the lower runway.
      for (let j = 0; j < 4; j++) {
        const y = top + 12 * j
        for (let x = 228 + 38 * (j % 2); x < 2420; x += 76) {
          line(x, y + 6, x + 37, y + 6, 12, '#c1cce84a')
        }
      }
    }
    c.restore()
    c.lineWidth = 2
    c.strokeStyle = '#fafaff'
    c.shadowColor = '#d4eaff'
    c.shadowBlur = 5
    c.stroke(outline)
    c.shadowBlur = 0
  }
  platform(rightDeck[0], rightDeck[1], 571, 604)
  platform(rightDeck[2], rightDeck[3], 753, 776)
  // The full-width camera supplies these features itself. The narrow crop
  // exposes the same set between its own edges and the outer light towers.
  function shape(points: number[][], fill: string | CanvasGradient) {
    c.beginPath()
    for (const [x, y] of points) c.lineTo(x, y)
    c.closePath()
    c.fillStyle = fill
    c.fill()
  }
  // Backlit screen, metal supports, and three thin illuminated risers.
  for (const x of [364, 404]) line(x, 110, x + 12, 532, 5, '#62689f', 3)
  for (let i = 0; i < 10; i++) {
    const x = 364 + i * 1.2
    line(x + 40 * (i % 2), 110 + i * 42, x + 40 * (1 - (i % 2)), 152 + i * 42, 3, '#757db9')
  }
  shape(
    [
      [0, 110],
      [338, 110],
      [359, 495],
      [0, 495],
    ],
    gradient([
      [110, '#ffffff'],
      [206, '#fffefe'],
      [260, '#def6fc'],
      [333, '#9be5fa'],
      [367, '#99e5fb'],
      [420, '#a5e8fb'],
      [454, '#baedfa'],
      [495, '#f4feff'],
    ]),
  )
  for (let y = 123; y < 493; y += 5) line(0, y, 332 + (y - 112) * 0.052, y, 1.4, '#6e98d30d')
  line(49, 357, 222, 112, 22, '#e4c3ff81')
  glow(37, 373, 16, '#eb99ffdd')
  line(255, 113, 352, 272, 14, '#ffffffb0')
  line(312, 385, 352, 450, 7, '#f7ffffb0', 8)
  line(338, 110, 359, 495, 5, '#e3fcff', 12)
  for (let i = 0; i < 3; i++) {
    const y = 496 + i * 16,
      w = 387 + i * 18
    line(0, y + 8, w, y + 8, 16, '#9c8bda')
    line(0, y, w, y, 5, '#f7f9ff', 6)
    line(0, y + 14, w, y + 14, 3, '#7c74be')
  }
  shape(
    [
      [0, 543],
      [422, 543],
      [488, 582],
      [0, 582],
    ],
    gradient([
      [543, '#eeeaff'],
      [582, '#fbffff'],
    ]),
  )
  // White runway leading down to the chequered crosswalk.
  shape(
    [
      [0, 578],
      [481, 578],
      [515, 614],
      [312, 631],
      [471, 666],
      [0, 666],
    ],
    gradient([
      [578, '#fffffe'],
      [624, '#e8eafa'],
      [666, '#f7f8ff'],
    ]),
  )
  for (let i = 0; i < 4; i++) {
    const y = 665 + i * 20,
      w = 444 + i * 21
    line(0, y + 10, w, y + 10, 20, '#414585')
    line(0, y, w, y, 3, '#c4d6ff', 6)
    line(0, y + 16, w, y + 16, 5, '#303369')
  }
  for (let y = 746; y < 782; y += 12) {
    const width = 522 - (y - 746) * 2
    line(0, y + 6, width, y + 6, 13, '#f2f4ff')
    for (let x = 38 * (((y - 746) / 12) % 2); x < width - 24; x += 76)
      line(x, y + 6, x + 38, y + 6, 12, '#dce4f9')
  }
  for (const [x, y] of [
    [367, 646],
    [628, 718],
  ]) {
    line(x, y, x + 3, y + 34, 12, '#5b6496')
    line(x - 10, y + 34, x + 16, y + 34, 6, '#5e70a1')
    glow(x, y, 45, '#9bdeff')
    lamp(x, y, 10)
  }
  for (let x = 982; x < 2200; x += 232) {
    const y = 759
    c.fillStyle = '#534c97'
    c.fillRect(x - 13, y - 18, 26, 26)
    lamp(x, y - 17, 17)
  }
  glow(398, 878, 108, rose ? '#cfbfff20' : '#d7e4ff92')
  glow(654, 901, 178, rose ? '#7459fc26' : '#75c6ff60')
  glow(818, 165, 92, rose ? '#d165ff38' : '#c87eff65')
  const fade = c.createLinearGradient(0, 0, 2400, 0)
  fade.addColorStop(0.48, 'transparent')
  fade.addColorStop(0.7, '#31288126')
  fade.addColorStop(1, '#141142fb')
  c.fillStyle = fade
  c.fillRect(0, -930, 2400, 2400)
  if (rose) {
    // Mirror only the structure. Rings and diamonds alternate all the way
    // across the shot instead of reversing at the centre line.
    c.save()
    c.scale(-1, 1)
    c.drawImage(page, page.width / 2, 0, page.width / 2, page.height, 0, -930, 2400, 2400)
    c.restore()
    ribbon(-410, 101, 0, 82, false, -0.66)
    ribbon(-270, 99, 13, 106, true, -0.32)
    ribbon(-114, 99, -4, 108, false, -0.06)
    ribbon(68, 101, 4, 108, true, 0.19)
    ribbon(245, 105, 15, 106, false, 0.45)
    ribbon(414, 106, 10, 82, true, 0.68)
    glow(-24, 14, 292, '#cb7cffe0')
    for (const sign of [-1, 1]) {
      glow(sign * 359, 15, 160, '#e46ace80')
      glow(sign * 789, 101, 136, '#ffa2ccae')
      const wash = c.createLinearGradient(0, -14, 0, 234)
      wash.addColorStop(0, '#ffb5c700')
      wash.addColorStop(0.46, '#ff8bad95')
      wash.addColorStop(1, '#ff73bc00')
      shape(
        [
          [sign * 687, -14],
          [sign * 710, -14],
          [sign * 970, 234],
          [sign * 843, 234],
        ],
        wash,
      )
    }
  }
  return page
}

function studioTexture(rose: boolean) {
  const texture = new T.CanvasTexture(studioBackdrop(rose))
  texture.colorSpace = T.SRGBColorSpace
  if (!rose) {
    texture.wrapS = T.MirroredRepeatWrapping
    texture.repeat.x = 2
    texture.offset.x = -1
  }
  return texture
}

export function studioScenery(lights: ShowLights, roseSet: boolean) {
  // The camera layout stays fixed when a spectator changes the lighting.
  const rose = { value: roseSet }
  const sensing = { value: lights.sensing }
  const extension = { value: false }
  const nativePalette = { value: false }
  const cabinetGrade = new T.Matrix3()
  const motion = { value: new T.Vector4() }
  const material = new T.MeshBasicMaterial({ map: studioTexture(roseSet) })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.motion = motion
    shader.uniforms.rose = rose
    shader.uniforms.nativePalette = nativePalette
    shader.uniforms.sensing = sensing
    shader.uniforms.extension = extension
    shader.uniforms.stageGrade = { value: lights.grade }
    shader.uniforms.zones = { value: lights.zones }
    shader.vertexShader =
      'varying float wallX;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n wallX=position.x;')
    shader.fragmentShader =
      'varying float wallX;\n' +
      spatialLight +
      'uniform vec4 motion; uniform mat3 stageGrade; uniform bool rose; uniform bool nativePalette; uniform bool sensing; uniform bool extension;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      float horizontal=rose ? 2.*vMapUv.x-1. : vMapUv.x;
      vec2 p=vec2(abs(horizontal)*2400.,(1.-vMapUv.y)*2400.-930.);
      float sweep=pow(max(0.,cos(p.x*.012+p.y*.007-motion.x*1.9)),6.);
      // Keep the central LED wall steady as the light moves along the truss.
      float wash=rose ? .24 : 1.;
      diffuseColor.rgb+=vec3(.028,.052,.10)*sweep*motion.z*smoothstep(255.,428.,p.x)*wash;
      float wings=max(smoothstep(530.,1770.,p.x),smoothstep(45.,570.,-p.y));
      diffuseColor.rgb*=mix(vec3(1.),vec3(.20,.18,.42),wings*motion.w);
    `,
        )
        .replace(
          '#include <colorspace_fragment>',
          `#include <colorspace_fragment>
          vec3 wall = gl_FragColor.rgb;
          if(extension && p.y>810.) {
            // At the camera edge only the middle eight metres are runway.
            // A soft reflection of the white floor falls away into the seats.
            float radius=length(vec2(p.x/401.,max(0.,p.y-899.)/78.));
            float floor=1.-smoothstep(.88,1.08,radius);
            vec3 pearl=mix(vec3(.85,.78,.89),vec3(.97,.96,.98),smoothstep(210.,333.,p.x));
            wall=mix(wall,pearl,floor*(1.-smoothstep(900.,979.,p.y)));
          }
          float chroma = max(wall.r, max(wall.g,wall.b))-min(wall.r,min(wall.g,wall.b));
          float tint = sensing ? .08+.85*smoothstep(.035,.53,chroma) : (nativePalette ? 0. : 1.);
          vec2 metres=vec2(horizontal*24.,9.-p.y*.01);
          vec3 localGrade=rigLight(wall,stageGrade * wall,metres);
          vec3 lit = mix(wall, max(vec3(0.),localGrade),tint);
          gl_FragColor.rgb = mix(lit, vec3(.023,.028,.097),smoothstep(23.,34.,abs(wallX)));`,
        )
  }
  // The innermost pair is slightly left of the optical centre. Offset
  // only these two strips, keeping the rails and the side joins fixed.
  // Transition across the unbroken white floor, above the staircase.
  const heights = [
    -930,
    0,
    110,
    440,
    rightDeck[0],
    582,
    600,
    rightDeck[1],
    626,
    665,
    rightDeck[2],
    rightDeck[3],
    900,
    1470,
  ]
  const closeHeights = [
    -930,
    0,
    112,
    440,
    portraitDeck[0],
    582,
    600,
    portraitDeck[1],
    630,
    730,
    portraitDeck[2],
    portraitDeck[3],
    1024,
    1594,
  ]
  // A side seat or a docked menu can expose more than 24 m on one side.
  // Reflect only the outer wall, leaving the calibrated centre at 25 cm intervals.
  const wall = new T.PlaneGeometry(100, 24, 192 + 4, heights.length - 1)
  const uv = wall.getAttribute('uv')
  const position = wall.getAttribute('position')
  const terraces = terraceLights(motion, false, lights, rose, nativePalette, extension)
  const closeTerraces = terraceLights(motion, true, lights, rose, nativePalette, extension)
  closeTerraces.add(runwayLight(motion, lights))
  let lastCrop: boolean | undefined
  // Pin just the four central light strips to the broadcast at the join.
  function ceilingOffset(x: number) {
    const knots = [
      [-704, 0],
      [-433, 35],
      [-250, 59],
      [-121, 63],
      [77, 11],
      [250, 9],
      [475, 0],
    ]
    for (let i = 1; i < knots.length; i++) {
      const [a, from] = knots[i - 1],
        [b, to] = knots[i]
      if (x >= a && x <= b) return T.MathUtils.lerp(from, to, T.MathUtils.smoothstep(x, a, b))
    }
    return 0
  }
  function setPortrait(portrait: boolean) {
    if (lastCrop === portrait) return
    lastCrop = portrait
    terraces.visible = !portrait
    closeTerraces.visible = portrait
    const columns = wall.parameters.widthSegments + 1
    for (let i = 0; i < uv.count; i++) {
      const column = (i % columns) - (columns - 1) / 2
      const outer = Math.abs(column) > 96
      const x = outer ? Math.sign(column) * (Math.abs(column) === 97 ? 3400 : 5000) : column * 25
      const u = 0.5 + (outer ? Math.sign(column) * 1400 : x) / 4800
      const row = Math.floor(i / columns)
      const y = heights[row]
      const shift =
        !rose.value && y < 600 ? 22 * (1 - T.MathUtils.smoothstep(Math.abs(u - 0.5) * 4800, 150, 200)) : 0
      const deckIndex = rightDeck.indexOf(y)
      const deck = deckAt(u - 0.5, rose.value)
      const landscapeY = deckIndex >= 0 ? deck[deckIndex] : y
      const projectedY = portrait ? closeHeights[row] : landscapeY
      // The LED wall in the broadcast ends in the dark truss on the left.
      // Keep the full-width deck centred and ease this join out behind the PA.
      let align = 0
      if (portrait && y <= 110) {
        align = ceilingOffset(x)
        if (y === 110) {
          const corner = T.MathUtils.smoothstep(x, -680, -440) * (1 - T.MathUtils.smoothstep(x, -325, -50))
          align = T.MathUtils.lerp(align, 96, corner)
          // The last strip above the LED wall runs almost vertically at
          // the right join. Ease out the adjustment before the side truss.
          const strip = T.MathUtils.smoothstep(x, 120, 227) * (1 - T.MathUtils.smoothstep(x, 263, 335))
          align -= 24 * strip
        }
      }
      position.setXY(i, (x + align) / 100, 9 - projectedY / 100)
      uv.setXY(i, u + shift / 4800, 1 - (y + 930) / 2400)
    }
    position.needsUpdate = true
    uv.needsUpdate = true
    wall.computeBoundingSphere()
  }
  const scenery = new T.Mesh(wall, material)
  scenery.name = 'studio-backdrop'
  scenery.add(terraces, closeTerraces)
  function updatePalette(roseSet: boolean, extend: boolean) {
    extension.value = extend
    sensing.value = lights.sensing
    nativePalette.value = lights.rose && !lights.sensing
    if (nativePalette.value) cabinetGrade.identity()
    else cabinetGrade.copy(lights.grade)
    if (rose.value === roseSet) return
    rose.value = roseSet
    lastCrop = undefined
    // The two canvases have different sizes and need separate GPU storage.
    material.map!.dispose()
    material.map = studioTexture(roseSet)
  }
  return { scenery, motion, setPortrait, updatePalette, rose, nativePalette, cabinetGrade }
}

// Project two fans of coloured light across the front steps. Coordinates
// are fractions of the 9 m set height, measured out from the player edge.
// The wash lives entirely on the stage. The player supplies no pixels.
function runwayLight(motion: { value: T.Vector4 }, { grade, zones }: ShowLights) {
  const pair = new T.Group()
  // Diffuse light sits immediately in front of the set, behind the crowd.
  // Nothing in this pass samples or blurs a foreground arm or the player.
  const face = new T.PlaneGeometry(2.8, 4.5)
  const light = new T.ShaderMaterial({
    uniforms: { motion, grade: { value: grade }, zones: { value: zones } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 stage;
      void main() {
        vec4 p = modelMatrix * vec4(position, 1.);
        stage = vec2(p.x / 9., 1. - p.y / 9.);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      uniform vec4 motion;
      ${spatialLight}
      uniform mat3 grade;
      varying vec2 stage;
      void main() {
        float side = step(0., stage.x);
        float x = max(0., abs(stage.x) - 9./32.);
        float y = stage.y;
        float drift = sin(motion.x * .74 + side * 1.4) * .06 * motion.z;
        float slope = y - (.55 + drift) * x;
        float width = .029 + .38 * x;
        vec3 lilac = mix(vec3(.38,.36,.60), vec3(.50,.43,.67), side);
        vec3 pearl = mix(vec3(.76,.72,.84), vec3(.66,.64,.81), side);
        vec3 tone = mix(vec3(.75,.73,.84), lilac, smoothstep(.688-width, .688+width, slope));
        // Soft, crossing reflections from the lavender and ice-blue follow spots.
        float band = y + (.46 + drift) * x + .034 * side;
        tone = mix(tone, vec3(.4,.65,.88), (.61 - .48 * side) * smoothstep(.765,.85,band));
        tone = mix(tone, pearl, smoothstep(.84-width,.84+width,band));
        tone += .11 * exp(-pow(abs(band - .836)/width,2.));
        float spread = smoothstep(.57,.775,slope);
        float ray = x - .098 + (.23 + drift) * (y - .8);
        float shaft = .37 * exp(-ray*ray*1050.) + .53 * exp(-ray*ray*14500.);
        float bounce = x - .082 - (.33 - drift) * (y - .8);
        shaft += .14 * exp(-bounce*bounce*2400.) + .38 * exp(-bounce*bounce*31500.);
        tone += vec3(.58,.72,.94) * shaft * min(motion.z,1.);
        float falloff = 1. - smoothstep(.01, .066 + .119 * spread, x);
        float alpha = smoothstep(.55,.635,slope) * (1. - smoothstep(.988,1.002,y));
        gl_FragColor = vec4(max(vec3(0.), rigLight(tone,grade*tone,vec2(stage.x,1.-stage.y)*9.)), alpha * falloff);
      }`,
  })
  for (const side of [-1, 1]) {
    const fan = new T.Mesh(face, light)
    fan.position.set(side * ((9 * 9) / 32 + 0.5), 2.2, 0.025)
    pair.add(fan)
  }
  return pair
}

// Broad, pearl-white enclosures with a perforated grille over both drivers.
export const cabinetWidth = 2.6
export const cabinetHeight = 4.2
export function studioSpeaker(
  motion: { value: T.Vector4 },
  grade: T.Matrix3,
  nativePalette: { value: boolean },
) {
  const page = document.createElement('canvas')
  page.width = 448
  page.height = 728
  const c = page.getContext('2d')!
  c.fillStyle = '#fefeff'
  c.fillRect(0, 0, 448, 728)
  const backing = c.createLinearGradient(0, 0, 420, 715)
  backing.addColorStop(0, '#d6d7fa')
  backing.addColorStop(0.5, '#9da2d3')
  backing.addColorStop(1, '#a7b0d5')
  c.beginPath()
  c.roundRect(12, 13, 424, 702, 11)
  c.fillStyle = backing
  c.fill()
  c.save()
  c.clip()
  function driver(y: number, r: number) {
    const cone = c.createRadialGradient(224, y, 0, 224, y, r)
    for (const [offset, color] of [
      [0, '#191935'],
      [0.34, '#191736'],
      [0.41, '#16132f'],
      [0.52, '#292250'],
      [0.8, '#31296b'],
      [0.88, '#110e37'],
      [0.95, '#241d55'],
      [1, '#3d3979'],
    ] as const)
      cone.addColorStop(offset, color)
    c.beginPath()
    c.arc(224, y, r, 0, Math.PI * 2)
    c.fillStyle = cone
    c.shadowColor = '#363268ad'
    c.shadowBlur = 9
    c.fill()
    c.shadowBlur = 0
    const shine = c.createLinearGradient(224, y - r, 224, y + r)
    shine.addColorStop(0, '#beaeff61')
    shine.addColorStop(0.33, '#8a80ef0a')
    shine.addColorStop(0.72, '#675fc238')
    shine.addColorStop(1, '#dad4ff13')
    c.fillStyle = shine
    c.fill()
    c.beginPath()
    c.arc(224, y, r * 0.38, 0, Math.PI * 2)
    c.fillStyle = '#15102eab'
    c.fill()
  }
  driver(234, 164)
  driver(521, 84)
  // Staggered openings stay visible when scaled down on a narrow display.
  c.fillStyle = '#1218417a'
  c.strokeStyle = '#f7f9ff50'
  c.lineWidth = 1.35
  for (let row = 0; row < 71; row++) {
    for (let x = 12 + 6 * (row % 2); x < 452; x += 12) {
      const y = 15 + row * 10
      c.beginPath()
      c.arc(x, y, 4.45, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
  }
  c.restore()
  const texture = new T.CanvasTexture(page)
  texture.colorSpace = T.SRGBColorSpace
  const grille = new T.MeshBasicMaterial({ map: texture })
  // Project mirrored violet beams over the grilles from the floor lights.
  grille.onBeforeCompile = (shader) => {
    shader.uniforms.motion = motion
    shader.uniforms.nativePalette = nativePalette
    shader.uniforms.stageGrade = { value: grade }
    shader.vertexShader =
      'varying float wing;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n wing=sign(modelMatrix[3].x);',
      )
    shader.fragmentShader =
      'uniform vec4 motion; uniform mat3 stageGrade; uniform bool nativePalette; varying float wing;\n' +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      #include <map_fragment>
      vec2 point=vec2(vMapUv.x-.5,.679-vMapUv.y)*vec2(448.,728.);
      float pulse=pow(.5+.5*cos(2.*motion.y),4.);
      float dist=abs(length(point)-(nativePalette ? 75. : 64.));
      float led=exp(-dist*dist/18.)+.22*exp(-dist*dist/410.);
      if(nativePalette) {
        // Preserve the cone highlights under the charcoal mesh.
        float luma=dot(diffuseColor.rgb,vec3(.25,.65,.10));
        float metal=mix(.36,1.,smoothstep(.46,.95,luma));
        float cone=1.-smoothstep(148.,165.,length(point));
        diffuseColor.rgb=vec3(1.,.98,1.02)*(luma*mix(metal,1.28,cone)+.009);
        diffuseColor.rgb+=vec3(1.,.37,.56)*led*(.10+.67*pulse);
        float x=(vMapUv.x-.5)*wing;
        float h=vMapUv.y;
        float angle=.28+.26*sin(motion.x*.94);
        vec2 rays=vec2(x-.27+h*angle,x-.48+h*(1.42-angle));
        vec2 light=exp(-rays*rays*470.)+.25*exp(-rays*rays*105.);
        diffuseColor.rgb+=vec3(.155,.012,.69)*(light.x+light.y)*motion.z;
      } else {
        diffuseColor.rgb*=1.-motion.w*.18;
        diffuseColor.rgb+=vec3(.76,.39,.96)*led*(.028+.72*pulse);
      }
      `,
        )
        .replace(
          '#include <colorspace_fragment>',
          '#include <colorspace_fragment>\n gl_FragColor.rgb = max(vec3(0.),stageGrade * gl_FragColor.rgb);',
        )
  }
  return grille
}

// One instanced quad per penlight. The halo moves with the entire stick,
// so a swing can cross its neighbours without being clipped to a grid.
function terraceLights(
  motion: { value: T.Vector4 },
  portrait: boolean,
  show: ShowLights,
  rose: { value: boolean },
  nativePalette: { value: boolean },
  extension: { value: boolean },
) {
  const lights: number[] = []
  const tints: number[] = []
  const color = new T.Color()
  let seed = 271
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function row(start: number, end: number, y: number, spacing: number, height: number, phase: number) {
    for (let x = start; x < end; x += spacing) {
      const px = x + spacing * 0.46 * (random() - 0.5)
      const py = y + height * (height < 40 ? 0.13 : 0.29) * (random() - 0.5)
      color.set(houseColor(random())).convertLinearToSRGB()
      tints.push(color.r, color.g, color.b)
      lights.push(
        px / 100,
        9 - py / 100,
        (height * (0.9 + 0.2 * random())) / 100,
        phase + 0.97 * random() + 0.59 * Math.sin(px * 0.011),
      )
    }
  }
  const rows = portrait ? 5 : 3
  // Widen by 10.08 m, a whole number of seats at both row spacings.
  const end = 2380 + 1008
  for (let i = 0; i < rows; i++) {
    for (const side of [-1, 1]) {
      const deck = portrait ? portraitDeck : side < 0 ? leftDeck : rightDeck
      const band = (deck[2] - deck[1]) / rows
      const edge = 430 + (i * 86) / (rows - 1)
      row(side < 0 ? -end : edge, side < 0 ? -edge : end, deck[1] + band * (i + 0.87), 21, 31, i * Math.PI)
    }
  }
  const front = (portrait ? portraitDeck : rightDeck)[3] + 65
  for (let i = 0; i < 6; i++) row(-end + 23 * (i % 2), end, front + i * 56, 48, 62, i * 2.25)
  // The first upper row is at about 2.5 m in both crops. The last lower
  // row sits farther down the wall in portrait.
  const lastRowY = 9 - (front + 5 * 56) / 100
  const geometry = new T.InstancedBufferGeometry()
  const plane = new T.PlaneGeometry()
  geometry.setIndex(plane.index)
  geometry.setAttribute('position', plane.getAttribute('position'))
  geometry.setAttribute('lightData', new T.InstancedBufferAttribute(new Float32Array(lights), 4))
  geometry.setAttribute('tint', new T.InstancedBufferAttribute(new Float32Array(tints), 3))
  geometry.instanceCount = lights.length / 4
  const material = new T.ShaderMaterial({
    uniforms: {
      motion,
      rose,
      nativePalette,
      extension,
      grade: { value: show.grade },
      zones: { value: show.zones },
      sticks: { value: show.sticks },
      previousSticks: { value: show.previousSticks },
      waveProgress: show.waveProgress,
      follow: { value: show.sync },
    },
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      uniform vec4 motion;
      uniform bool rose;
      uniform bool nativePalette;
      uniform bool extension;
      ${spatialLight}
      uniform mat3 grade;
      ${penlightWave}
      uniform vec2 follow;
      attribute vec4 lightData;
      attribute vec3 tint;
      varying vec3 light;
      varying vec2 local;
      varying float brightness;
      void main(){
        float phase=motion.y+lightData.w;
        vec2 base=lightData.xy;
        float size=lightData.z;
        float visible=1.;
        if(extension && base.y<1.1) {
          // Below the checked floor the lights are 62.4 cm apart. Remove
          // the random seat jitter where rows continue through the join.
          float index=floor((.47-base.y)/.56+.5);
          float odd=mod(index,2.);
          float column=floor((lightData.x-.23*odd)/.48);
          base.x=column*.624+.11-.20*odd-(column<0. ? .085 : 0.);
          base.y=.46-.57*index;
          visible=smoothstep(.91,1.12,length(vec2(base.x/4.,max(0.,-base.y)/1.12)));
        }
        light=max(vec3(0.),rigLight(tint,grade*tint,lightData.xy));
        float theta=-.37*cos(motion.y-.1-.055*sin(lightData.w));
        if(rose) {
          // Alternating rows form a soft chevron across the distant seats.
          float row=base.y<1.1 ? floor((.46-base.y)/.57+.5) : floor((base.y-.15)/.44);
          float bank=mod(floor(base.x/(base.y<1.1 ? .624 : .21)+.5)+row+step(base.x,0.),2.);
          vec3 diode = bank < 1. ? vec3(1.,.12,.16) : vec3(.49,.15,1.);
          light=nativePalette ? diode : mix(diode,light,.86);
          theta=(.25+.20*cos(motion.y+lightData.w*.12)) * (mod(row,2.)*2.-1.);
          size=base.y<1.1 ? .70 : size*1.19;
        }
        float depth=clamp((2.5-base.y)/${(2.5 - lastRowY).toFixed(2)},0.,1.);
        light=waveTint(light,tint,depth);
        vec2 up=vec2(sin(theta),cos(theta));
        vec2 across=vec2(up.y,-up.x);
        local=position.xy*vec2(.92,1.92);
        vec2 p=base+size*(1.2*across*local.x+up*(.9*(local.y+.5)+.1*follow.y));
        float sweep=.5+.5*cos(motion.y*.5-abs(lightData.x)*.65+lightData.y*.42);
        brightness=(.79+.09*cos(phase*2.)+.19*sweep*sweep+.17*follow.y)*smoothstep(-2.8,.1,lightData.y)*(1.-motion.w*.24);
        brightness*=visible*(1.-smoothstep(23.,34.,abs(base.x)));
        if(rose) brightness*=1.06;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,.009,1.);
      }`,
    fragmentShader: `
      uniform bool rose;
      varying vec2 local;
      varying float brightness;
      varying vec3 light;
      void main(){
        vec2 d=vec2(local.x,max(abs(local.y)-.5,0.));
        float r2=dot(d,d);
        float core=1.-smoothstep(.023,.073,sqrt(r2));
        float glow=exp(-r2*29.);
        vec3 color=(vec3(.27,.28,.4)+light*.42)*core+light*.53*glow;
        if(rose) {
          core=1.-smoothstep(.003,.069,sqrt(r2));
          color=vec3(.92,.88,.96)*core + light*(.62*exp(-r2*41.)+.055*exp(-r2*10.));
        }
        gl_FragColor=vec4(color,brightness);
      }`,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.frustumCulled = false
  return mesh
}
