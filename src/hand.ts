import * as T from 'three'
import { stickColors, blueEnd, violetEnd } from './penlight-colors'

// The grip, fingers and cuffs share a swept cross-section. Control points are
// in millimetres: center, first radius and optional second radius.
type Station = [number, number, number, number, number?]
const forward = new T.Vector3(0, 0, 1)
const up = new T.Vector3(0, 1, 0)

function makeGrip() {
  const points: number[] = []
  const surface: number[] = []
  const index: number[] = []

  function sweep(kind: number, stations: Station[], axis = forward, sides = 18, smooth = 3) {
    const centers = stations.map(([x, y, z]) => new T.Vector3(x, y, z))
    const radii = stations.map(([, , , a, b]) => new T.Vector3(a, b ?? a, 0))
    const curve = new T.CatmullRomCurve3(centers, false, 'catmullrom', 0.45)
    const width = new T.CatmullRomCurve3(radii, false, 'catmullrom', 0.45)
    const count = (centers.length - 1) * smooth
    for (let k = 0; k <= count; k++) {
      const t = k / count
      const center = curve.getPoint(t)
      const radius = width.getPoint(t)
      const tangent = curve.getTangent(t)
      const b = new T.Vector3().crossVectors(axis, tangent).normalize()
      const a = new T.Vector3().crossVectors(tangent, b)
      const start = surface.length
      for (let i = 0; i < sides; i++) {
        const angle = (i * 2 * Math.PI) / sides
        const p = center
          .clone()
          .addScaledVector(a, radius.x * Math.cos(angle))
          .addScaledVector(b, radius.y * Math.sin(angle))
        points.push(p.x, p.y, p.z)
        surface.push(kind)
        if (k === 0) continue
        const v = start + i
        const w = start + ((i + 1) % sides)
        index.push(v - sides, v, w - sides, w - sides, v, w)
      }
    }
  }

  // Palm, knuckles and four fingers bending around the handle, from index to little finger.
  sweep(1, [
    [19, -46, 5, 1],
    [18, -42, 5, 17, 14],
    [17, -35, 5, 28, 19],
    [18, -19, 3, 32, 21],
    [19, 5, 1, 32, 20],
    [18, 22, 0, 30, 19],
    [16, 33, -2, 24, 16],
    [13, 38, -5, 15, 13],
    [10, 40, -6, 1],
  ])
  for (const [height, r, inset] of [
    [29, 10.4, 0],
    [9.3, 10.8, 0],
    [-10.7, 10.1, 1],
    [-29.1, 8.9, 3],
  ]) {
    sweep(
      1,
      [
        [27, height, -4, r * 0.6],
        [20, height, -17, r + 1, r + 2],
        [7, height + 1, -24, r + 0.7, r + 1],
        [-13, height + 1, -22, r, r + 1],
        [-23, height, -12, r + 0.3, r + 0.6],
        [-24, height - 1, 2, r - 0.2, r],
        [-18, height - 2, 16 - inset, r, r - 0.3],
        [-8, height - 1, 21 - inset, r - 1, r - 1],
        [-3, height - 1, 22 - inset, r - 3],
        [0, height, 22 - inset, 0.2],
      ],
      up,
    )
  }

  // Thumb crosses the proximal side of the curled index finger.
  sweep(
    1,
    [
      [32, -25, 19, 8],
      [24, -15, 22, 17, 18],
      [15, -1, 24, 18, 17],
      [5, 10, 27, 14, 13],
      [-8, 15, 30, 12, 12],
      [-20, 20, 29, 11, 11.5],
      [-28, 27, 21, 10.7, 11],
      [-30, 31, 15, 8, 9],
      [-31, 33, 12, 2],
      [-31, 33, 11.8, 0.1],
    ],
    up,
  )

  // Wrist with a ribbed cuff, a narrow reflective stripe and the sleeve folds.
  const elbow = new T.Vector3(0.47, -0.8, 0.49).normalize()
  function sleeve(kind: number, profile: number[][]) {
    sweep(
      kind,
      profile.map(([d, width, depth]) => {
        const p = new T.Vector3(22, -16, 18).addScaledVector(elbow, d)
        return [p.x, p.y, p.z, width, depth ?? width * 1.15]
      }),
    )
  }
  sleeve(1, [
    [-12, 18],
    [0, 24],
    [19, 25],
    [36, 24],
    [62, 24],
  ])
  sleeve(0, [
    [23, 22],
    [25, 29],
    [27, 30],
    [34, 30],
    [49, 31],
    [64, 32],
  ])
  sleeve(4, [
    [31, 29.6],
    [31.8, 30.5],
    [34, 30.6],
    [34.8, 29.7],
  ])
  sleeve(2, [
    [49, 30],
    [52, 36],
    [59, 38],
    [67, 37],
    [71, 35],
    [78, 42],
    [91, 44],
    [108, 41],
    [126, 46],
    [183, 48],
    [245, 51],
    [325, 54],
  ])

  // Moulded grip, stepped collar, luminous trim and frosted acrylic diffuser.
  function lathe(kind: number, profile: number[][]) {
    sweep(
      kind,
      profile.map(([y, r]) => [0, y, 0, r]),
      forward,
      52,
      1,
    )
  }
  lathe(3, [
    [-60, 0.1],
    [-59.9, 13],
    [-59, 15],
    [-57, 15.8],
    [-53, 15.8],
    [-52, 14.5],
    [35, 14.7],
    [40, 16],
    [47, 17],
    [49, 18],
    [50, 18.8],
    [61, 19],
    [62, 20.5],
    [64, 21.7],
    [70, 21.7],
    [71.5, 21],
    [72, 18],
  ])
  lathe(4, [
    [44, 16],
    [44.4, 17],
    [46.4, 17.3],
    [46.6, 16],
  ])
  lathe(4, [
    [58, 18.8],
    [58.2, 19.4],
    [60.1, 19.4],
    [60.3, 18.8],
  ])
  lathe(5, [
    [64, 21.5],
    [64.6, 22.1],
    [68.4, 22.1],
    [69, 21.5],
  ])
  lathe(6, [
    [71, 19],
    [72, 21.5],
    [73.5, 24],
    [76, 25],
    [295, 25],
    [297, 24.6],
    [298.5, 23.5],
    [299.5, 22],
    [300, 20],
    [300, 0.01],
  ])

  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('kind', new T.Float32BufferAttribute(surface, 1))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

const vertex = /* glsl */ `
  attribute float kind;
  varying float surface;
  varying vec3 pos;
  varying vec3 n;
  varying vec3 eye;
  void main() {
    surface = kind;
    pos = position;
    n = normal;
    vec4 view = modelViewMatrix * vec4(position,1.);
    eye = -view.xyz * mat3(modelViewMatrix);
    gl_Position = projectionMatrix * view;
  }
`

const fragment = /* glsl */ `
  uniform vec3 baseTint, tipTint;
  uniform mat3 stageGrade;
  varying float surface;
  varying vec3 pos;
  varying vec3 n;
  varying vec3 eye;
  void main() {
    vec3 tint = mix(baseTint, tipTint, smoothstep(90.,276.,pos.y));
    vec3 N = normalize(n);
    // Smooth the web of the thumb into the wrist beneath the fabric.
    if(surface > .5 && surface < 1.5 && pos.z > 12.) {
      vec3 arm = normalize(vec3(.47,-.8,.49));
      vec3 v = pos-vec3(22.,-16.,18.);
      vec3 radial = v-arm*dot(v,arm);
      float palm = smoothstep(-9.,10.,pos.x)*(1.-smoothstep(-9.,11.,pos.y));
      if(length(radial) > 1.) N = normalize(mix(N,normalize(radial),palm*smoothstep(12.,26.,pos.z)));
    }
    vec3 V = normalize(eye);
    float face = max(0., dot(N,V));
    float rim = pow(1.-face, 2.4);
    float a = atan(pos.x, pos.z);
    vec3 color;
    if (surface > 5.5) {
      float center = smoothstep(.25,.93,face);
      float streak = pow(max(0.,sin(a*5.+.6)),18.)*.069;
      float cap = smoothstep(294.,299.,pos.y);
      float collar = 1.-smoothstep(71.,83.,pos.y);
      color = mix(tint*.88, vec3(.94,.95,1.) + tint*.16, .73*center);
      color += streak + .13*pow(1.-face,9.);
      color = mix(color,tint*.76, .35*cap + .41*collar);
      color += vec3(.27)*exp(-abs(pos.y-296.)*1.8);
    } else if (surface > 3.5 && surface < 4.5) {
      color = tint*.86 + vec3(.17+.33*face);
    } else if (surface > 2.5) {
      float glint = pow(max(0.,dot(N,normalize(vec3(-.85,.13,.51)))),11.);
      float bevel = smoothstep(.19,.87,N.y);
      color = vec3(.042,.058,.103) + glint*.17 + max(vec3(0.),stageGrade * vec3(.16,.11,.30))*rim;
      color += tint*(.17*rim + bevel*.64 + .07*smoothstep(32.,66.,pos.y));
      if(surface>4.5) color += (.045+.09*glint)*sin(a*83.) + vec3(.09,.085,.14);
    } else {
      // Keep the stage wash separate from the tube's own reflected light.
      vec3 light = vec3(0.,103.,0.)-pos;
      float spill = min(1.,5800./dot(light,light));
      float top = max(0.,dot(N,normalize(light)));
      float side = max(0.,dot(N,normalize(vec3(.64,.5,.2))));
      float edge = max(0.,dot(N,normalize(vec3(-.87,.15,-.54))));
      float fuzz = fract(sin(dot(floor(pos*2.8),vec3(12.1,31.8,7.7)))*162.13);
      float glove = float(surface > .5 && surface < 1.5);
      float ao = smoothstep(12.,33.,length(pos.xz));
      float fabric = 1.;
      if(surface<.5) fabric = .85+.15*sin((pos.x+pos.z*1.7)*2.5);
      color = vec3(.038,.044,.086) + glove*vec3(.045,.039,.048);
      vec3 wash = vec3(.16,.07,.21)*side + vec3(.17,.22,.44)*edge + vec3(.14,.12,.21)*rim;
      color += max(vec3(0.), stageGrade * wash);
      color += tint * spill * (.46*top + .52*pow(top,6.) + .28*rim);
      color *= (.69+.31*ao)*fabric*(.965+.07*fuzz);
    }
    gl_FragColor = sRGBTransferEOTF(vec4(color,1.));
    #include <colorspace_fragment>
  }
`

export function createHand() {
  const root = new T.Group()
  const neutral = new T.Matrix3()
  const uniforms = {
    baseTint: { value: new T.Color() },
    tipTint: { value: new T.Color() },
    stageGrade: { value: neutral },
  }
  const base = new T.Color()
  const tip = new T.Color()
  function setColor(hex: string) {
    const gradient = hex === stickColors.藍紫
    base.set(gradient ? blueEnd : hex).convertLinearToSRGB()
    tip.set(gradient ? violetEnd : hex).convertLinearToSRGB()
  }
  function illuminate(grade: T.Matrix3 | null, hit: number, matchStage = true) {
    uniforms.stageGrade.value = grade ?? neutral
    const low = uniforms.baseTint.value.copy(base)
    const high = uniforms.tipTint.value.copy(tip)
    if (matchStage && grade) {
      low.applyMatrix3(grade)
      high.applyMatrix3(grade)
    }
    low.multiplyScalar(1 + hit * 0.12)
    high.multiplyScalar(1 + hit * 0.12)
  }
  setColor(stickColors.藍紫)
  const hand = new T.Mesh(
    makeGrip(),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
    }),
  )
  hand.scale.setScalar(0.001)
  root.add(hand)

  // Feathered additive light surrounding the tube, facing the viewer at any
  // wrist angle. The opaque geometry masks the center of this pass.
  const halo = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: `
      varying vec2 p;
      void main() {
        p = position.xy*vec2(.154,.247);
        vec3 center = (modelViewMatrix * vec4(0.,.186,0.,1.)).xyz;
        vec3 axis = modelViewMatrix[1].xyz;
        vec3 across = normalize(cross(axis,-center))*length(axis);
        gl_Position = projectionMatrix * vec4(center + across*p.x + axis*p.y,1.);
      }
    `,
      fragmentShader: `
      uniform vec3 baseTint, tipTint;
      varying vec2 p;
      void main() {
        vec3 tint = mix(baseTint, tipTint, smoothstep(-.096,.090,p.y));
        float d = max(0.,length(vec2(p.x,max(0.,abs(p.y)-.092)))-.023);
        float glow = (.55*exp(-d*122.)+.21*exp(-d*29.))*(1.-smoothstep(.088,.13,d));
        gl_FragColor = sRGBTransferEOTF(vec4(tint*glow,glow));
        #include <colorspace_fragment>
      }
    `,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
      blendSrcAlpha: T.OneFactor,
      blendDstAlpha: T.OneMinusSrcAlphaFactor,
      side: T.DoubleSide,
      depthWrite: false,
      transparent: true,
      forceSinglePass: true,
    }),
  )
  root.add(halo)
  return { root, setColor, illuminate }
}
