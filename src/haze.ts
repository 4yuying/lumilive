import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import type { ShowLights } from './cues'
import { audienceLight, houseUniforms, type houseBeams } from './house-beams.ts'

// Tileable fractal noise in two independent channels, generated once.
export function hazeNoise(size = 128) {
  let state = 918273
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const octaves = [4, 8, 16, 32].map((cells) => ({
    cells,
    lattice: Float32Array.from({ length: cells * cells * 2 }, rand),
  }))
  function sample(u: number, v: number, channel: number) {
    let sum = 0,
      total = 0,
      weight = 0.5
    for (const { cells, lattice } of octaves) {
      const x = u * cells,
        y = v * cells
      const ix = Math.floor(x),
        iy = Math.floor(y)
      const fx = x - ix,
        fy = y - iy
      const sx = fx * fx * (3 - 2 * fx),
        sy = fy * fy * (3 - 2 * fy)
      const at = (i: number, j: number) => lattice[(((j % cells) * cells + (i % cells)) << 1) + channel]
      const a = at(ix, iy),
        b = at(ix + 1, iy),
        c = at(ix, iy + 1),
        d = at(ix + 1, iy + 1)
      sum += weight * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy)
      total += weight
      weight *= 0.55
    }
    return sum / total
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      data[i] = Math.round(sample(x / size, y / size, 0) * 255)
      data[i + 1] = Math.round(sample(x / size, y / size, 1) * 255)
      data[i + 3] = 255
    }
  }
  const texture = new T.DataTexture(data, size, size)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// Haze hangs in the room between the stage and the back rows. A few sheets
// at different depths read as volume once the camera moves. Each vertex
// samples the same moving cones as the audience, so a sweep slices through
// the haze. Only the cheap noise lookup runs per pixel.
const depths = [3.2, 6.4, 9.6, 12.8, 16, 19.2, 23, 27.5]

export function createHaze(
  lights: ShowLights,
  house: ReturnType<typeof houseBeams>['uniforms'],
  noise: T.Texture,
) {
  const uniforms = {
    ...house,
    cue: { value: lights.cue },
    glare: { value: lights.glare },
    houseLights: { value: 0 },
    density: { value: 1 },
    noise: { value: noise },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${houseUniforms}
      ${audienceLight}
      ${spatialLight}
      uniform mat3 grade;
      uniform vec4 cue;
      uniform vec3 glare;
      uniform float houseLights;
      varying vec3 light;
      varying vec2 drift;
      varying vec2 swirl;
      varying float fade;
      void main() {
        vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.);
        vec3 p = world.xyz;
        float layer = float(gl_InstanceID);
        // Densest just above the heads and close to the rig.
        float low = exp(-max(0., p.y + .8) * .26);
        float near = exp(-max(0., p.z - 2.5) * .075);
        vec3 base = vec3(.26, .34, 1.);
        vec3 wash = max(vec3(0.), rigLight(base, grade * base, vec2(p.x, 2.)));
        light = wash * cue.w * (.05 + .16 * near) * (.35 + .65 * low)
              + mix(vec3(.62, .72, 1.), wash, .45) * illumination(p) * 1.5
              + vec3(.9, .78, .62) * houseLights * (.04 + .035 * low)
              + glare * (.04 + .1 * near);
        float t = cue.x;
        drift = vec2(p.x * .038 + layer * .37 + t * .013, p.y * .05 - t * .004 + layer * .19);
        swirl = vec2(p.x * .071 - t * .009 + layer * .53, p.y * .093 + t * .006);
        // Thin out each sheet as the camera reaches it, and along its borders.
        fade = smoothstep(1.4, 5., length(cameraPosition - p))
             * smoothstep(0., .14, uv.x) * smoothstep(1., .86, uv.x)
             * smoothstep(0., .2, uv.y) * smoothstep(1., .62, uv.y);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D noise;
      uniform float density;
      varying vec3 light;
      varying vec2 drift;
      varying vec2 swirl;
      varying float fade;
      void main() {
        float a = texture2D(noise, drift).r;
        float b = texture2D(noise, swirl).g;
        float haze = smoothstep(.22, .9, a * .62 + b * .48);
        gl_FragColor = vec4(light * haze * fade * density, 1.);
      }
    `,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1, 56, 20), material, depths.length)
  mesh.name = 'haze'
  mesh.frustumCulled = false
  const dummy = new T.Object3D()
  depths.forEach((z, i) => {
    dummy.position.set(0, 6.5, z)
    dummy.scale.set(54, 21, 1)
    dummy.updateMatrix()
    mesh.setMatrixAt(i, dummy.matrix)
  })
  function update(density: number) {
    uniforms.houseLights.value = lights.house
    uniforms.density.value = density
    mesh.visible = density > 0
  }
  return { mesh, update }
}
