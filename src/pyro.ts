import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import { confettiLife, sparkDuration, type ShowLights } from './cues.ts'

// The deck folds down from the screen towards the front row. Effects stand
// just behind its lip, where the profile in apron.ts reaches 80% depth.
export function deckLip(x: number) {
  const arc = 1 - T.MathUtils.smoothstep(Math.abs(x), 0, 10.5)
  const depth = 0.8
  return new T.Vector3(
    x,
    0.016 - 0.136 * (depth / 0.89) - 0.21 * arc * depth,
    0.05 + (1.55 + 2.72 * arc) * depth,
  )
}

const hidden = 'gl_Position = vec4(2., 2., 2., 1.); return;'
// The player covers anything drawn in front of it, so the jets flank it.
const jetX = [-12.4, -10.6, -8.8, 8.8, 10.6, 12.4]
// The concert stage has a row of lamp boxes in front of its deck, up to
// z = 2.51 in lighting.ts. Seen from the front rows they stood between the
// viewer and a jet on the deck. There the jets stand at the front edge,
// ahead of the boxes, and keep the same clearance from the player.
const edgeX = [-11.7, -9.9, -8.1, 8.1, 9.9, 11.7]
const edgeY = 0.03
const edgeZ = 2.62
const sparksPerJet = 200
export const jetCount = jetX.length
// The spark and CO2 jets share these places.
export function jetBase(index: number, concert: boolean, stretch: number) {
  return concert ? new T.Vector3(edgeX[index], edgeY * stretch, edgeZ) : deckLip(jetX[index])
}

// Gerbs along the lip. Every streak relaunches each cycle while the jet is
// open, with a new direction per launch. Drag and gravity turn the glitter.
function createSparks() {
  const uniforms = {
    age: { value: Infinity },
    power: { value: 1 },
    calm: { value: 0 },
  }
  const plane = new T.PlaneGeometry()
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.attributes = { ...plane.attributes }
  const seeds: number[] = []
  let state = 271828
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < jetX.length * (sparksPerJet + 1); i++) seeds.push(rand(), rand(), rand(), rand())
  const jets = new T.InstancedBufferAttribute(new Float32Array(seeds.length), 4)
  geometry.setAttribute('jet', jets)
  geometry.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 4))
  geometry.instanceCount = jets.count
  function place(concert: boolean, stretch: number) {
    jetX.forEach((_, j) => {
      const base = jetBase(j, concert, stretch)
      // The first entry of each jet is the burning nozzle.
      for (let i = 0; i <= sparksPerJet; i++)
        jets.setXYZW(j * (sparksPerJet + 1) + i, base.x, base.y, base.z, i === 0 ? 1 : 0)
    })
    jets.needsUpdate = true
  }
  place(false, 1)
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float age;
      uniform float power;
      uniform float calm;
      attribute vec4 jet;
      attribute vec4 seed;
      varying vec2 local;
      varying vec3 tint;
      varying float glow;
      varying float nozzle;
      const float duration = ${sparkDuration.toFixed(2)};
      float hash(float n) { return fract(sin(n) * 43758.5453123); }
      void main() {
        nozzle = jet.w;
        local = position.xy * 2.;
        if (jet.w > .5) {
          float open = smoothstep(0., .12, age) * (1. - smoothstep(duration - .2, duration + .35, age));
          if (open <= 0.) { ${hidden} }
          glow = open * power * (.85 + .15 * sin(age * 37. + seed.x * 9.));
          tint = vec3(1., .62, .26);
          vec3 eye = normalize(cameraPosition - jet.xyz);
          vec3 right = normalize(cross(vec3(0., 1., 0.), eye));
          vec3 up = cross(eye, right);
          vec3 p = jet.xyz + vec3(0., .12, 0.) + (right * position.x + up * position.y) * 1.3;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
          return;
        }
        const float cycle = 1.5;
        float first = seed.x * cycle;
        float since = age - first;
        float n = floor(since / cycle);
        float t = since - n * cycle;
        float launch = first + n * cycle;
        float life = .85 + .6 * seed.y;
        if (since < 0. || launch > duration || t > life) { ${hidden} }
        float h1 = hash(n * 17.13 + seed.z * 91.7);
        float h2 = hash(n * 7.31 + seed.w * 53.3);
        float h3 = hash(n * 3.77 + seed.y * 19.1);
        // The last launches lose pressure as the gerb burns down.
        float pressure = 1. - .45 * smoothstep(duration - .7, duration, launch);
        float speed = (10. + 5. * h1) * (.58 + .42 * power) * pressure * (1. - .18 * calm);
        float a = 6.2832 * h2;
        float spread = .08 + .1 * h3;
        vec3 dir = normalize(vec3(cos(a) * spread, 1., sin(a) * spread + .04));
        vec3 v0 = dir * speed;
        const float tau = 1.1;
        float decay = exp(-t / tau);
        float k = tau * (1. - decay);
        vec3 g = vec3(0., -9.8, 0.);
        vec3 p = jet.xyz + v0 * k + g * tau * (t - k);
        vec3 v = v0 * decay + g * tau * (1. - decay);
        float spent = t / life;
        tint = mix(vec3(1., .94, .8), vec3(1., .6, .2), smoothstep(.05, .5, spent));
        tint = mix(tint, vec3(.85, .24, .05), smoothstep(.5, 1., spent));
        glow = (1. - smoothstep(.55, 1., spent)) * (.72 + .28 * sin(t * 71. + seed.z * 40.)) * (.55 + .45 * power);
        // A short motion streak along the velocity, at least a pixel or so wide.
        vec3 toEye = cameraPosition - p;
        vec3 trail = v * .03 + dir * .015;
        vec3 across = normalize(cross(trail, toEye));
        float width = .02 + .0016 * length(toEye);
        vec3 q = p - trail * (.5 - position.y) + across * position.x * width * 2.;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 local;
      varying vec3 tint;
      varying float glow;
      varying float nozzle;
      void main() {
        float a;
        if (nozzle > .5) {
          float r = length(local);
          a = (.7 * exp(-r * r * 9.) + .18 * exp(-r * 3.)) * (1. - smoothstep(.8, 1., r));
        } else {
          float x = abs(local.x);
          a = exp(-x * x * 6.) * smoothstep(-1., .6, local.y);
        }
        gl_FragColor = vec4(tint * a * glow * 2.2, 1.);
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'stage-sparks'
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, uniforms, place }
}

const cannonX = [-7.6, -4.6, -1.6, 1.6, 4.6, 7.6]
const tapes = 240
const papers = 720
const silver = [0.86, 0.88, 0.95]
const gold = [1, 0.79, 0.44]
const paperColors = [
  [0.96, 0.96, 1],
  [1, 0.62, 0.82],
  [0.6, 0.82, 1],
  [0.78, 0.67, 1],
  [1, 0.86, 0.52],
]

// Silver tape and paper from cannons at the lip. Drag stops the shot within a
// second, then every piece flutters down through the light over the seats.
function createConfetti(lights: ShowLights) {
  const uniforms = {
    age: { value: Infinity },
    amount: { value: 1 },
    floorY: { value: -1 },
    houseLights: { value: 0 },
    // The pastel studio sets fill every shadow. The arena stays dark.
    ambient: { value: 0.18 },
    cue: { value: lights.cue },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    glare: { value: lights.glare },
  }
  const strip = new T.PlaneGeometry(1, 1, 1, 8)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = strip.index
  geometry.attributes = { ...strip.attributes }
  const start: number[] = []
  const launch: number[] = []
  const shape: number[] = []
  const paint: number[] = []
  let state = 314159
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < tapes + papers; i++) {
    const tape = i < tapes
    const cannon = i % cannonX.length
    const lip = deckLip(cannonX[cannon])
    // Alternate cannons fire a beat apart.
    start.push(lip.x, lip.y + 0.15, lip.z, (cannon % 2) * 0.28 + rand() * 0.06)
    const speed = tape ? 16 + 12 * rand() : 22 + 12 * rand()
    const dir = new T.Vector3(
      (rand() - 0.5) * (tape ? 0.7 : 0.9) + lip.x * 0.03,
      1 + 0.45 * rand(),
      1 + 1.1 * rand(),
    ).normalize()
    launch.push(dir.x * speed, dir.y * speed, dir.z * speed, tape ? 1 : 0)
    shape.push(rand(), rand(), rand(), rand())
    const color = tape
      ? rand() < 0.75
        ? silver
        : gold
      : paperColors[Math.floor(rand() * paperColors.length)]
    paint.push(color[0], color[1], color[2], rand())
  }
  geometry.setAttribute('start', new T.InstancedBufferAttribute(new Float32Array(start), 4))
  geometry.setAttribute('launch', new T.InstancedBufferAttribute(new Float32Array(launch), 4))
  geometry.setAttribute('shape', new T.InstancedBufferAttribute(new Float32Array(shape), 4))
  geometry.setAttribute('paint', new T.InstancedBufferAttribute(new Float32Array(paint), 4))
  geometry.instanceCount = tapes + papers
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${spatialLight}
      uniform float age;
      uniform float amount;
      uniform float floorY;
      uniform float houseLights;
      uniform float ambient;
      uniform vec4 cue;
      uniform mat3 grade;
      uniform vec3 glare;
      attribute vec4 start;
      attribute vec4 launch;
      attribute vec4 shape;
      attribute vec4 paint;
      varying vec3 albedo;
      varying vec3 lightColor;
      varying vec3 normalOut;
      varying vec3 towardsEye;
      varying float metal;
      varying float fill;
      const float life = ${confettiLife.toFixed(1)};
      vec3 turn(vec3 v, vec3 axis, float angle) {
        return v * cos(angle) + cross(axis, v) * sin(angle) + axis * dot(axis, v) * (1. - cos(angle));
      }
      void main() {
        float t = age - start.w;
        float seed = paint.w;
        // A gentler profile fires fewer pieces. Each piece keeps its slot.
        if (t < 0. || t > life || fract(seed * 7.13) >= amount) { ${hidden} }
        bool tape = launch.w > .5;
        float tau = tape ? .5 : .36;
        float fall = tape ? .85 + .35 * fract(seed * 3.1) : 1.05 + .55 * fract(seed * 5.7);
        vec3 drift = vec3(.22 * sin(seed * 40.), -fall, .35 + .15 * cos(seed * 27.));
        float decay = exp(-t / tau);
        float k = tau * (1. - decay);
        vec3 p = start.xyz + launch.xyz * k + drift * (t - k);
        vec3 velocity = launch.xyz * decay + drift * (1. - decay);
        // A pendulum flutter once the shot has slowed down.
        float w = 1.2 + 1.4 * shape.z;
        float sway = (tape ? .32 : .2) * smoothstep(.5, 2.2, t);
        p.x += sway * sin(w * t + seed * 20.);
        p.z += .6 * sway * cos(.8 * w * t + seed * 11.);
        // Shrink each piece away at arm's length, at the end of its life and
        // among the heads, instead of letting it cut through the camera.
        float size = smoothstep(.5, 1.4, length(cameraPosition - p))
                   * (1. - smoothstep(life - 1.8, life, t))
                   * smoothstep(floorY - .2, floorY + .6, p.y);
        if (size < .02) { ${hidden} }
        vec3 n;
        vec3 q;
        if (tape) {
          // Streamers trail the shot, then hang and twist on the way down.
          vec3 hang = normalize(vec3(.3 * sin(seed * 9. + t * .7), 1., .25 * cos(seed * 5. + t * .5)));
          vec3 axis = normalize(mix(normalize(velocity), hang, smoothstep(.15, 1.4, t)));
          vec3 side = normalize(cross(axis, abs(axis.z) < .9 ? vec3(0., 0., 1.) : vec3(1., 0., 0.)));
          vec3 other = cross(axis, side);
          float along = position.y;
          float len = (1.1 + .8 * shape.w) * smoothstep(0., .25, t);
          float twist = along * (5. + 3. * shape.z) + t * (2.2 + 2. * shape.z) + seed * 30.;
          vec3 width = side * cos(twist) + other * sin(twist);
          n = other * cos(twist) - side * sin(twist);
          float curl = .09 * sin(along * 6.3 + t * 1.6 + seed * 8.);
          q = p + (axis * along * len + width * position.x * .036 + side * curl) * size;
          metal = 1.;
        } else {
          vec3 axis = normalize(vec3(sin(shape.x * 6.2832), cos(shape.y * 3.1416), cos(shape.x * 6.2832)));
          float angle = t * (5. + 7. * shape.z) + seed * 31.;
          vec3 flake = vec3(position.x * .05, position.y * .066, 0.) * (.8 + .4 * shape.w);
          q = p + turn(flake, axis, angle) * size;
          n = turn(vec3(0., 0., 1.), axis, angle);
          // A few foil squares among the paper.
          metal = step(.82, fract(seed * 11.3));
        }
        vec3 base = vec3(.42, .5, 1.);
        vec3 stage = max(vec3(0.), rigLight(base, grade * base, vec2(q.x, 3.)));
        lightColor = stage * (.45 + .55 * min(cue.w, 1.3)) + glare * .6 + vec3(.9, .8, .68) * houseLights * .3;
        albedo = paint.rgb;
        fill = ambient;
        normalOut = n;
        towardsEye = cameraPosition - q;
        gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 albedo;
      varying vec3 lightColor;
      varying vec3 normalOut;
      varying vec3 towardsEye;
      varying float metal;
      varying float fill;
      void main() {
        vec3 n = normalize(normalOut);
        vec3 e = normalize(towardsEye);
        if (dot(n, e) < 0.) n = -n;
        vec3 toStage = normalize(vec3(0., .5, -1.));
        float diffuse = .45 + .5 * abs(dot(n, toStage)) + .3 * abs(n.y);
        vec3 r = reflect(-e, n);
        float rig = pow(max(0., dot(r, normalize(vec3(0., 1., -.25)))), 10.);
        float fans = pow(max(0., dot(r, normalize(vec3(0., -.55, 1.)))), 6.);
        float front = pow(max(0., dot(r, toStage)), 18.);
        vec3 shine = mix(lightColor, vec3(1.), .5);
        vec3 paper = albedo * (fill + .75 * lightColor * diffuse);
        vec3 foil = albedo * (fill + .5 * lightColor) + shine * (1.8 * rig + 1.1 * fans + 2. * front);
        gl_FragColor = vec4(mix(paper, foil, metal), 1.);
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'confetti'
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, uniforms }
}

// Two-cell blinders on the front truss, between the existing lamps. They
// only ever fade in once and decay, never strobe.
function createBlinders(halo: T.Texture) {
  const cells: T.Vector3[] = []
  for (const x of [-9.78, -6.52, -3.26, 3.26, 6.52, 9.78])
    for (const offset of [-0.17, 0.17]) cells.push(new T.Vector3(x + offset, 9.55, 0.35))
  const material = new T.MeshBasicMaterial({
    map: halo,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, cells.length * 2)
  mesh.name = 'blinders'
  mesh.frustumCulled = false
  mesh.visible = false
  const dummy = new T.Object3D()
  function place(stretch: number) {
    cells.forEach((cell, i) => {
      dummy.position.set(cell.x, cell.y * stretch, cell.z)
      dummy.scale.setScalar(0.5)
      dummy.updateMatrix()
      mesh.setMatrixAt(2 * i, dummy.matrix)
      dummy.position.z += 0.02
      dummy.scale.setScalar(2.6)
      dummy.updateMatrix()
      mesh.setMatrixAt(2 * i + 1, dummy.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, material, place }
}

function haloTexture() {
  const page = document.createElement('canvas')
  page.width = page.height = 128
  const c = page.getContext('2d')!
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [p, a] of [
    [0, 1],
    [0.08, 0.9],
    [0.2, 0.42],
    [0.45, 0.12],
    [1, 0],
  ])
    g.addColorStop(p, 'rgba(255,255,255,' + a + ')')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
  const texture = new T.CanvasTexture(page)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

export function createPyro(lights: ShowLights) {
  const root = new T.Group()
  const halo = haloTexture()
  const sparks = createSparks()
  const confetti = createConfetti(lights)
  const blinders = createBlinders(halo)
  root.add(sparks.mesh, confetti.mesh, blinders.mesh)
  let stretch = 0
  let perch = ''
  function update(studio: boolean, reduced: boolean, venueStretch: number, floorY: number) {
    const { sparkAge, confettiAge } = lights
    const machines = !studio + ' ' + venueStretch
    if (machines !== perch) {
      perch = machines
      sparks.place(!studio, venueStretch)
    }
    sparks.mesh.visible = !reduced && sparkAge >= 0 && sparkAge < sparkDuration + 1.2
    sparks.uniforms.age.value = sparkAge
    sparks.uniforms.power.value = lights.sparkPower
    sparks.uniforms.calm.value = lights.calm
    confetti.mesh.visible = !reduced && confettiAge >= 0 && confettiAge < confettiLife + 0.4
    confetti.uniforms.age.value = confettiAge
    confetti.uniforms.amount.value = lights.confettiAmount
    confetti.uniforms.floorY.value = floorY
    confetti.uniforms.houseLights.value = lights.house
    confetti.uniforms.ambient.value = studio ? 0.55 : 0.2
    // The concert truss carries the blinders. Studio sets keep only the wash.
    const level = lights.blinder
    blinders.mesh.visible = !reduced && !studio && level > 0.01
    if (blinders.mesh.visible) {
      if (stretch !== venueStretch) blinders.place((stretch = venueStretch))
      blinders.material.color.setRGB(1, 0.8, 0.6).multiplyScalar(Math.min(1.4, level * 1.6))
    }
  }
  function dispose() {
    halo.dispose()
  }
  return { root, update, dispose }
}
