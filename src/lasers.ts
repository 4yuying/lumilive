import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import type { ShowLights } from './cues'

// Three heads on the front truss, clear of the lamps and blinders, and two
// on the deck at the wings. Each head throws a fan of thin beams over the
// audience, always above head height.
const heads: [x: number, y: number, z: number, floor: number, beams: number][] = [
  [-11.41, 9.72, 0.32, 0, 9],
  [0, 9.72, 0.32, 0, 9],
  [11.41, 9.72, 0.32, 0, 9],
  [-10.55, 0.3, 1.1, 1, 7],
  [10.55, 0.3, 1.1, 1, 7],
]

export function createLasers(lights: ShowLights, noise: T.Texture) {
  const uniforms = {
    cue: { value: lights.cue },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    strength: { value: 0 },
    stretch: { value: 1 },
    pixel: { value: 0.001 },
    noise: { value: noise },
  }
  const plane = new T.PlaneGeometry(1, 1, 1, 6)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.attributes = { ...plane.attributes }
  const head: number[] = []
  const ray: number[] = []
  heads.forEach(([x, y, z, floor, beams], index) => {
    for (let i = 0; i < beams; i++) {
      head.push(x, y, z, floor)
      ray.push(beams > 1 ? (i / (beams - 1)) * 2 - 1 : 0, index, 0, 0)
    }
  })
  geometry.setAttribute('head', new T.InstancedBufferAttribute(new Float32Array(head), 4))
  geometry.setAttribute('ray', new T.InstancedBufferAttribute(new Float32Array(ray), 4))
  geometry.instanceCount = head.length / 4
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
      uniform float strength;
      uniform float stretch;
      uniform float pixel;
      attribute vec4 head;
      attribute vec4 ray;
      varying float across;
      varying float along;
      varying vec3 tint;
      varying float bright;
      varying vec2 hazeAt;
      // Aim points on a plane over the seats. Three figures: a fan that pans
      // and tilts with the phrase, crossing scans, and a turning tunnel.
      vec3 figure(float shape, vec3 origin, float slot, float beat) {
        if (shape < .5) {
          float pan = 5. * sin(beat * .3927 + origin.x * .1);
          float tilt = .5 + .5 * sin(beat * .19635);
          return vec3(slot * 11. + pan, mix(1.4, 6.5, tilt), 22.);
        }
        if (shape < 1.5) {
          float s = sin(beat * .7854 + slot * 2.1 + origin.x * .3);
          float c = cos(beat * .3927 + slot * 1.3);
          return vec3(12. * s, 2. + 3. * (.5 + .5 * c), 22.);
        }
        float a = slot * 3.1416 + beat * .3927;
        return vec3(origin.x * .25 + 5. * cos(a), 3.6 + 2.4 * sin(a), 22.);
      }
      void main() {
        float beat = cue.y;
        vec3 origin = vec3(head.x, head.y * stretch, head.z);
        float bar = floor(beat / 8.);
        float blend = smoothstep(7., 8., mod(beat, 8.));
        vec3 aim = mix(figure(mod(bar, 3.), origin, ray.x, beat), figure(mod(bar + 1., 3.), origin, ray.x, beat), blend);
        vec3 dir = normalize(aim - origin);
        along = uv.y;
        vec3 p = origin + dir * (along * 34.);
        vec3 toEye = cameraPosition - p;
        float dist = length(toEye);
        // Keep the core at least about one and a half pixels wide.
        float core = max(.012, pixel * dist * 1.6);
        across = position.x * 6.;
        p += normalize(cross(dir, toEye)) * position.x * core * 6.;
        vec3 base = ray.y < .5 || ray.y > 1.5 && ray.y < 2.5 ? vec3(.75, .3, 1.) : ray.y < 1.5 ? vec3(.3, .5, 1.) : vec3(.2, 1., .55);
        vec3 c = max(vec3(0.), rigLight(base, grade * base, origin.xy));
        // Lasers are monochromatic. Keep the hue of the cue, at full saturation.
        float lo = min(min(c.r, c.g), c.b), hi = max(max(c.r, c.g), c.b);
        vec3 pure = max(vec3(0.), c - .7 * lo) / max(hi - .7 * lo, 1e-3);
        tint = mix(vec3(1.), pure, smoothstep(.02, .15, hi - lo));
        float pulse = .78 + .22 * pow(.5 + .5 * cos(beat * 6.2832), 3.);
        bright = strength * pulse * (head.w > .5 ? .8 : 1.);
        hazeAt = vec2(p.x * .05 + p.z * .035 + cue.x * .01, p.y * .07 - cue.x * .004);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      varying float across;
      varying float along;
      varying vec3 tint;
      varying float bright;
      varying vec2 hazeAt;
      void main() {
        float x = across;
        float beam = exp(-x * x * 1.5) + .12 * exp(-x * x * .25);
        float reach = (1. - smoothstep(.55, 1., along)) * (.6 + .4 * exp(-along * 4.));
        // The beam is only visible where it crosses haze.
        float haze = .62 + .38 * texture2D(noise, hazeAt).r;
        gl_FragColor = vec4(tint * beam * reach * haze * bright * .9, 1.);
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'lasers'
  mesh.frustumCulled = false
  mesh.visible = false
  function update(reduced: boolean, stretch: number, pixel: number) {
    uniforms.strength.value = lights.lasers
    uniforms.stretch.value = stretch
    uniforms.pixel.value = pixel
    mesh.visible = !reduced && lights.lasers > 0.01
  }
  return { mesh, update }
}
