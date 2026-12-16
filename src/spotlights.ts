import { spatialLight } from './spatial-light.ts'
import type { ShowLights } from './cues'
import * as T from 'three'

// One batch per independently visible rig. Each moving head has a real
// origin and throw in the room. The cross section faces the spectator.
const vertex = /* glsl */ `
  ${spatialLight}
  uniform vec4 cue;
  uniform mat3 grade;
  attribute vec4 origin;
  attribute vec4 aim;
  attribute vec4 lamp;
  varying vec2 cone;
  varying vec3 color;
  varying float intensity;
  void main() {
    float time=cue.x, beat=cue.y;
    float phase=origin.w;
    float side=sign(origin.x);
    float travel=cos(beat*.3927 + phase*.31);
    float angle=aim.x + aim.w * (sin(time*.78 + phase)*.68 + side*travel*.53);
    // Tilt into the aisle, then back towards the stage. The pivot stays
    // attached to its lamp even when the camera moves between seats.
    vec3 axis=vec3(-sin(angle),cos(angle),.12+.10*cos(phase+time*.65));
    vec3 eye=cameraPosition-origin.xyz;
    vec3 across=normalize(cross(axis,eye));
    float t=uv.y;
    float radius=mix(min(.36,aim.z*.46),aim.z,t);
    vec3 point=origin.xyz + axis*(t*aim.y) + across*(position.x*radius);
    cone=vec2(position.x*2.,t);
    float roll=.5+.5*cos(beat*1.5708-.52*abs(origin.x)-.4*phase);
    float focus=.5+.5*cos(beat*3.14159+phase*.24);
    intensity=lamp.w*cue.w*(.43+.26*roll*roll+.13*focus*focus+.35*cue.z);
    color=max(vec3(0.),rigLight(lamp.rgb,grade*lamp.rgb,origin.xy));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
  }
`
const fragment = /* glsl */ `
  varying vec2 cone;
  varying vec3 color;
  varying float intensity;
  void main() {
    float x=abs(cone.x);
    float t=cone.y;
    float haze=(1.-smoothstep(.02,1.,x))*.56 + (1.-smoothstep(.12,.62,x))*.44;
    float fade=(1.-t)*(1.-t)/(1.+1.46*t);
    gl_FragColor=vec4(color,haze*fade*intensity);
  }
`

export function spotlights({ cue, grade, zones }: ShowLights) {
  const banks = new Map<T.Group, number[]>()
  const tint = new T.Color()
  function add(
    group: T.Group,
    x: number,
    y: number,
    z: number,
    angle: number,
    length: number,
    width: number,
    color: number,
    power: number,
    sway: number,
    phase: number,
  ) {
    if (!banks.has(group)) banks.set(group, [])
    tint.set(color).convertLinearToSRGB()
    banks.get(group)!.push(x, y, z, phase, angle, length, width, sway, tint.r, tint.g, tint.b, power)
  }
  const material = new T.ShaderMaterial({
    uniforms: { cue: { value: cue }, grade: { value: grade }, zones: { value: zones } },
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
  function build() {
    for (const [group, data] of banks) {
      const plane = new T.PlaneGeometry()
      const geo = new T.InstancedBufferGeometry()
      geo.index = plane.index
      geo.attributes = { ...plane.attributes }
      const instances = new T.InstancedInterleavedBuffer(new Float32Array(data), 12)
      for (const [i, name] of ['origin', 'aim', 'lamp'].entries())
        geo.setAttribute(name, new T.InterleavedBufferAttribute(instances, 4, i * 4))
      geo.instanceCount = instances.count
      const shafts = new T.Mesh(geo, material)
      shafts.frustumCulled = false
      group.add(shafts)
    }
    banks.clear()
  }
  return { add, build }
}
