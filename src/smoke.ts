import * as T from 'three'
import type { ShowLights } from './cues'
import { playerMask } from './player-mask.ts'
import { jetBase, jetCount } from './pyro.ts'
import { spatialLight } from './spatial-light.ts'

const hidden = 'gl_Position = vec4(2., 2., 2., 1.); return;'
// The valve stays open this long. Each puff then rises and spreads for a
// couple of seconds before it thins out.
export const co2Open = 1.3
const co2Life = 2.6
const puffsPerJet = 34

// CO2 jets stand with the spark jets, which flank the player. A burst leaves
// the nozzle at speed, drag stops it within about four metres and the cloud
// keeps rising slowly as it spreads and thins. The stage light colours it.
function createCo2(lights: ShowLights, wall: { value: T.Vector2 }, noise: T.Texture) {
  const nozzles = Array.from({ length: jetCount }, () => new T.Vector3())
  const uniforms = {
    nozzles: { value: nozzles },
    age: { value: Infinity },
    power: { value: 1 },
    cue: { value: lights.cue },
    glare: { value: lights.glare },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    playerWall: wall,
    noise: { value: noise },
  }
  const plane = new T.PlaneGeometry()
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.attributes = { ...plane.attributes }
  let state = 314159
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const puffs: number[] = []
  for (let j = 0; j < jetCount; j++)
    for (let i = 0; i < puffsPerJet; i++) puffs.push(j, (i + rand() * 0.6) / puffsPerJet, rand(), rand())
  geometry.setAttribute('puff', new T.InstancedBufferAttribute(new Float32Array(puffs), 4))
  geometry.instanceCount = puffs.length / 4
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    // Premultiplied, so the cloud dims what is behind it a little.
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${spatialLight}
      uniform vec3 nozzles[${jetCount}];
      uniform float age;
      uniform float power;
      uniform vec4 cue;
      uniform vec3 glare;
      uniform mat3 grade;
      attribute vec4 puff;
      varying vec2 local;
      varying vec2 grain;
      varying vec3 light;
      varying float density;
      varying vec3 world;
      void main() {
        float t = age - puff.y * ${co2Open.toFixed(2)};
        if (t < 0. || t > ${co2Life.toFixed(2)}) { ${hidden} }
        vec3 base = nozzles[int(puff.x)];
        // Fast out of the nozzle, stopped by drag, then a slow buoyant rise.
        const float tau = .34;
        float speed = (15. + 4. * puff.z) * (.7 + .3 * power);
        float rise = speed * tau * (1. - exp(-t / tau)) + .5 * t;
        float lean = (puff.w - .5) * .5;
        vec3 center = base + vec3(lean * rise * .09, rise, (puff.z - .5) * rise * .03);
        // A narrow column that only blooms out as it stalls near the top.
        float stall = smoothstep(.15, .9, t);
        float size = .12 + .06 * rise + .55 * stall + .08 * t;
        vec3 eye = normalize(cameraPosition - center);
        vec3 right = normalize(cross(vec3(0., 1., 0.), eye));
        vec3 up = cross(eye, right);
        float spin = puff.w * 6.2832 + t * (puff.z - .5);
        vec2 corner = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * position.xy;
        vec3 p = center + (right * corner.x + up * corner.y) * size * 2.;
        local = position.xy * 2.;
        grain = corner * .35 + puff.zw * 3. + vec2(0., -t * .08);
        world = p;
        // Dense as it leaves the nozzle, thinning as it spreads.
        density = power * smoothstep(0., .06, t) * (1. - smoothstep(.55, ${co2Life.toFixed(2)}, t))
                * (.5 + 1.1 * exp(-t * 2.4));
        vec3 white = vec3(.82, .86, 1.);
        vec3 wash = max(vec3(0.), rigLight(white, grade * white, center.xy));
        light = min(vec3(1.2), mix(white, wash, .55) * (.35 + .65 * cue.w) + glare * .22);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${playerMask}
      uniform sampler2D noise;
      varying vec2 local;
      varying vec2 grain;
      varying vec3 light;
      varying float density;
      varying vec3 world;
      void main() {
        float r = length(local);
        float billow = texture2D(noise, grain).r * .7 + texture2D(noise, grain * 2.3).g * .45;
        float a = (1. - smoothstep(.25, 1., r + .35 * (billow - .5))) * density;
        a *= smoothstep(.1, .9, clearOfPlayer(world));
        a = clamp(a * .42, 0., .7);
        gl_FragColor = vec4(light * a, a);
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'co2'
  mesh.frustumCulled = false
  mesh.visible = false
  return { mesh, uniforms, nozzles }
}

// Low fog over the front of the stage: a few sheets that are dense near the
// floor, drift outward from the centre and take the stage light. It thins
// out before the video, so it never seems to pass behind the screen.
const sheets = [0.7, 1.6, 2.5, 3.4]

function createFog(lights: ShowLights, wall: { value: T.Vector2 }, noise: T.Texture) {
  const uniforms = {
    level: { value: 0 },
    cue: { value: lights.cue },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    glare: { value: lights.glare },
    playerWall: wall,
    noise: { value: noise },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${spatialLight}
      uniform vec4 cue;
      uniform mat3 grade;
      uniform vec3 glare;
      varying vec3 world;
      varying vec3 light;
      varying vec2 flow;
      varying vec2 curl;
      varying float edge;
      void main() {
        vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.);
        world = p.xyz;
        float layer = float(gl_InstanceID);
        float t = cue.x;
        // Dry-ice fog spills off the stage toward both sides.
        flow = vec2(world.x * .05 - sign(world.x) * t * .018 + layer * .31, world.y * .11 + layer * .17);
        curl = vec2(world.x * .09 + t * .011 + layer * .5, world.y * .2 - t * .007);
        vec3 white = vec3(.7, .76, 1.);
        vec3 wash = max(vec3(0.), rigLight(white, grade * white, vec2(world.x, 1.)));
        light = min(vec3(1.2), mix(white, wash, .6) * (.3 + .7 * cue.w) + glare * .2);
        edge = smoothstep(0., .12, uv.x) * smoothstep(1., .88, uv.x);
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      ${playerMask}
      uniform sampler2D noise;
      uniform float level;
      varying vec3 world;
      varying vec3 light;
      varying vec2 flow;
      varying vec2 curl;
      varying float edge;
      void main() {
        float a = texture2D(noise, flow).r;
        float b = texture2D(noise, curl).g;
        float puff = smoothstep(.25, .85, a * .65 + b * .5);
        // Thick on the floor with a soft, uneven top.
        float top = .55 + .5 * b;
        float low = 1. - smoothstep(.05, top, world.y);
        float clear = smoothstep(.05, .9, clearOfPlayer(world));
        gl_FragColor = vec4(light * puff * low * edge * clear * level * .15, 1.);
      }
    `,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1, 48, 6), material, sheets.length)
  mesh.name = 'low-fog'
  mesh.frustumCulled = false
  mesh.visible = false
  const dummy = new T.Object3D()
  sheets.forEach((z, i) => {
    dummy.position.set(0, 0.55, z)
    dummy.scale.set(46, 1.5, 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  })
  return { mesh, uniforms }
}

export function createSmoke(lights: ShowLights, wall: { value: T.Vector2 }, noise: T.Texture) {
  const co2 = createCo2(lights, wall, noise)
  const fog = createFog(lights, wall, noise)
  const root = new T.Group()
  root.add(fog.mesh, co2.mesh)
  let placed = ''
  function update(concert: boolean, stretch: number, enabled: boolean) {
    const { co2Age, co2Power } = lights
    co2.mesh.visible = enabled && co2Age >= 0 && co2Age < co2Open + co2Life
    if (co2.mesh.visible) {
      const key = concert + ' ' + stretch
      if (key !== placed) {
        placed = key
        co2.nozzles.forEach((nozzle, i) => nozzle.copy(jetBase(i, concert, stretch)))
      }
      co2.uniforms.age.value = co2Age
      co2.uniforms.power.value = co2Power
    }
    fog.uniforms.level.value = enabled ? lights.fog : 0
    fog.mesh.visible = fog.uniforms.level.value > 0.01
  }
  return { root, update }
}
