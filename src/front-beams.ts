import * as T from 'three'
import type { ShowLights } from './cues'
import { playerMask } from './player-mask.ts'
import { spatialLight } from './spatial-light.ts'

// Moving lights on the front truss and the towers swing toward the seats.
// Every lamp stands outside the player and is aimed just beside the viewer's
// eye, on the side away from the video. Seen from the eye, a beam aimed that
// way runs outward from its lamp at every angle, so it crosses the towers and
// the room in front of the stage but never the video, which nothing may
// cover. The beams are drawn after the crowd, so heads in front still hide
// them, and they stop well short of the viewer.
const count = 8

export function createFrontBeams(lights: ShowLights, wall: { value: T.Vector2 }, noise: T.Texture) {
  const source = Array.from({ length: count }, () => new T.Vector3())
  const axis = source.map(() => new T.Vector3())
  const reach = new Float32Array(count)
  const power = new Float32Array(count)
  const uniforms = {
    source: { value: source },
    axis: { value: axis },
    reach: { value: reach },
    power: { value: power },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    playerWall: wall,
    noise: { value: noise },
    drift: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${spatialLight}
      uniform vec3 source[${count}];
      uniform vec3 axis[${count}];
      uniform float reach[${count}];
      uniform float power[${count}];
      uniform mat3 grade;
      varying vec2 local;
      varying float radius;
      varying vec3 tint;
      varying float strength;
      varying float lens;
      varying vec3 world;
      void main() {
        int i = gl_InstanceID % ${count};
        lens = float(gl_InstanceID / ${count});
        vec3 pos = source[i];
        vec3 dir = axis[i];
        vec3 eye = normalize(cameraPosition - pos);
        vec3 base = mix(vec3(.45, .56, 1.), vec3(.62, .9, 1.), float(i % 2));
        tint = max(vec3(0.), rigLight(base, grade * base, pos.xy));
        // How squarely the lamp faces the viewer, 0 to 1.
        float facing = smoothstep(.9, .998, dot(dir, eye));
        if (lens > .5) {
          // The lens blooms as it turns toward the viewer. It stays small
          // enough to keep clear of the video.
          vec3 right = normalize(cross(vec3(0., 1., 0.), eye));
          vec3 up = cross(eye, right);
          local = position.xy;
          radius = 1.;
          strength = power[i] * (1. + 2.2 * facing);
          vec3 p = pos + eye * .06 + (right * position.x + up * position.y) * (.2 + .32 * facing);
          world = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
          return;
        }
        float t = uv.y * reach[i];
        // Interpolate physical offsets and divide by the radius per pixel,
        // which keeps the tapered quad free of a diagonal seam.
        radius = .12 + .062 * t;
        local = vec2(position.x * radius, uv.y);
        vec3 across = normalize(cross(dir, eye));
        vec3 p = pos + dir * t + across * local.x;
        world = p;
        strength = power[i] * (2.6 + 1.2 * facing);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      ${playerMask}
      uniform sampler2D noise;
      uniform float drift;
      varying vec2 local;
      varying float radius;
      varying vec3 tint;
      varying float strength;
      varying float lens;
      varying vec3 world;
      void main() {
        float clear = smoothstep(.2, 1.2, clearOfPlayer(world));
        if (lens > .5) {
          float r = length(local);
          float bloom = .8 * exp(-r * r * 6.) + 1.1 * exp(-r * r * 45.);
          bloom *= 1. - smoothstep(.72, 1., r);
          gl_FragColor = vec4(mix(tint, vec3(1.), .6) * bloom * strength * clear, 1.);
          return;
        }
        float x = abs(local.x) / radius;
        float along = local.y;
        float core = .62 * exp(-x * x * 4.5) + .42 * exp(-x * x * 26.);
        // Haze drifting through the shaft.
        float grain = texture2D(noise, world.xy * .085 + vec2(world.z * .043, -drift)).r;
        float haze = .45 + 1.05 * grain;
        float fade = smoothstep(0., .04, along) * (1. - smoothstep(.45, 1., along)) / (1. + .8 * along);
        fade *= 1. - smoothstep(.8, 1., x);
        // A white-hot core keeps the shaft visible over the coloured walls.
        vec3 color = mix(tint, vec3(1.), .35 * exp(-x * x * 20.));
        gl_FragColor = vec4(color * core * haze * fade * strength * clear, 1.);
      }
    `,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count * 2)
  mesh.name = 'front-beams'
  mesh.frustumCulled = false
  mesh.visible = false
  const aim = new T.Vector3()
  const toEye = new T.Vector3()

  // Four lamps on the truss above the video and two on each tower beside it.
  // The angle says which way, seen from the eye, a beam may run: up from the
  // truss, outward from a tower.
  function place(i: number, halfWidth: number, stretch: number) {
    const side = i % 2 ? 1 : -1
    const row = i >> 1
    if (row < 2) {
      source[i].set(side * halfWidth * (row ? 0.86 : 0.38), 9 * stretch + 0.85, 0.9)
      return Math.PI / 2 - side * (row ? 0.55 : 0.2)
    }
    const tilt = row === 2 ? -0.25 : 0.2
    source[i].set(side * (halfWidth + 1.4), (row === 2 ? 3.1 : 6.5) * stretch, 1.4)
    return side > 0 ? tilt : Math.PI - tilt
  }

  function update(eye: T.Vector3, halfWidth: number, stretch: number, enabled: boolean) {
    const { cue, profile, rush } = lights
    const level = enabled ? cue.w * profile.sweeps : 0
    mesh.visible = level > 0.01
    if (!mesh.visible) {
      power.fill(0)
      return
    }
    uniforms.drift.value = cue.x * 0.02
    const energy = cue.z
    for (let i = 0; i < count; i++) {
      const outward = place(i, halfWidth, stretch)
      const phase = i * 1.7 + (i % 2) * 0.4
      const swing = 0.5 * Math.sin(cue.x * 0.42 + phase) + 0.2 * Math.sin((cue.y * Math.PI) / 4 + phase)
      // Most of the time the beams play over the room. Once a phrase, and on a
      // hit, a drop or the finale, they come round and pass beside the viewer.
      const phrase = (0.5 + 0.5 * Math.sin((cue.y * Math.PI) / 8 + phase * 0.9)) ** 3
      const approach = Math.max(phrase * (0.35 + 0.65 * energy), rush)
      const angle = outward + swing
      const x = Math.cos(angle)
      const y = Math.sin(angle)
      // The cone widens with distance from the lamp. Pass the viewer with room
      // to spare, so the eye stays outside it, from the balcony too.
      toEye.subVectors(eye, source[i])
      const distance = toEye.length()
      const across = Math.sqrt(Math.max(0.09, 1 - ((x * toEye.x + y * toEye.y) / distance) ** 2))
      const nearest = (1.4 * (0.12 + 0.062 * distance)) / across
      const offset = Math.max(T.MathUtils.lerp(11, 2.2, approach), nearest)
      aim.set(eye.x + offset * x, eye.y + offset * y, eye.z)
      axis[i].copy(aim).sub(source[i])
      reach[i] = axis[i].length() * 0.8
      axis[i].normalize()
      power[i] = level * (0.5 + 0.5 * energy) * (0.75 + 0.35 * approach)
    }
  }
  return { mesh, update }
}
