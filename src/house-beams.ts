import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import type { ShowLights } from './cues'

// The haze and the light on the audience share the same cones in world
// coordinates. The outermost pair lights the front rows at a steeper angle.
const count = 8
export const houseUniforms = /* glsl */ `
  uniform vec3 source[${count}];
  uniform vec3 aimAt[${count}];
  uniform float power[${count}];
`

// Both the floor and the lens see the same lamp aperture. Evaluate the
// angle in world space so an aisle seat catches a different sweep.
export const houseOptics = /* glsl */ `
  ${houseUniforms}
  const int lampCount = ${count};
  vec3 lampTint(int i) {
    return mix(vec3(.42,.53,1.), vec3(.55,.89,1.), float(i%2));
  }
  float alignment(vec3 axis, vec3 eye) {
    return smoothstep(.965,.9994,dot(axis,eye));
  }
`

export const audienceLight = /* glsl */ `
  float illumination(vec3 point) {
    float sum = 0.;
    for(int i=0; i<${count}; i++) {
      vec3 offset = point-source[i];
      float t = max(0.,dot(offset,aimAt[i]));
      vec3 radial = offset-t*aimAt[i];
      float radius = .25+.104*t;
      sum += power[i]*(1.-smoothstep(.04,1.,dot(radial,radial)/(radius*radius)));
    }
    return min(1.4,sum);
  }
`

export function houseBeams(lights: ShowLights) {
  const source = Array.from({ length: count }, () => new T.Vector3())
  const aimAt = source.map(() => new T.Vector3())
  const power = new Float32Array(count)
  const uniforms = {
    source: { value: source },
    aimAt: { value: aimAt },
    power: { value: power },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: /* glsl */ `
      ${houseOptics}
      ${spatialLight}
      uniform mat3 grade;
      varying vec2 local;
      varying vec3 tint;
      varying float strength;
      varying float lens;
      varying float direct;
      varying float radius;
      void main() {
        int i=gl_InstanceID % lampCount;
        vec3 pos=source[i];
        vec3 axis=aimAt[i];
        vec3 view=cameraPosition-pos;
        vec3 eye=normalize(view);
        vec3 across=cross(axis,eye);
        // When the axis crosses the eye the shaft foreshortens and the
        // emitter blooms. Keep the glow attached to the actual fixture.
        direct=alignment(axis,eye);
        tint=max(vec3(0.),rigLight(lampTint(i),grade*lampTint(i),pos.xy));
        lens=float(gl_InstanceID / lampCount);
        radius=1.;
        if(lens>1.5) {
          // In an off-axis view the optical centre moves with the spectator.
          // Mirror the emitter about that point, keeping its halo circular.
          local=position.xy;
          vec4 image=projectionMatrix*viewMatrix*vec4(pos,1.);
          vec2 centre=-projectionMatrix[2].xy*image.w;
          image.xy=centre-.72*(image.xy-centre);
          image.xy+=local*vec2(projectionMatrix[0][0],projectionMatrix[1][1])*(1.7+.94*direct);
          gl_Position=vec4(image.xy,-.99*image.w,image.w);
          strength=power[i]*direct*direct*.82;
          return;
        }
        if(lens>.5) {
          local=position.xy;
          pos.xy+=local*(2.9+2.75*direct);
          pos.z+=.08;
          strength=power[i]*(.36+1.45*direct);
        } else {
          float reach=min(34.,max(0.,view.z)*.90/axis.z);
          float t=uv.y*reach;
          // Interpolate physical offsets before normalising. A direct UV
          // interpolation would leave a diagonal seam across the tapered quad.
          radius=.25+.104*t;
          local=vec2(position.x*radius,uv.y);
          float miss=length(across);
          pos+=axis*t+across/max(.001,miss)*local.x;
          // Let the flare take over before the projected shaft flips.
          strength=power[i]*(.94+.68*direct)*smoothstep(.003,.047,miss);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 local;
      varying vec3 tint;
      varying float strength;
      varying float lens;
      varying float direct;
      varying float radius;
      vec3 spectrum(float radius, float width) {
        vec3 band=(radius-vec3(.57,.55,.53))/width;
        return exp(-band*band);
      }
      void main() {
        vec2 d=abs(local);
        if(lens>1.5) {
          float r=length(d);
          vec3 ghost=.094*spectrum(r,.053)+tint*(.07*exp(-r*r*3.)+.09*exp(-r*r*65.));
          gl_FragColor=vec4(ghost,strength*(1.-smoothstep(.76,1.,r)));
        } else if(lens>.5) {
          float r=length(d);
          float core=1.-smoothstep(.018,.085,r);
          float veil=exp(-r*8.)+(.22+.18*direct)*exp(-r*2.6);
          float streak=exp(-d.y*136.-d.x*3.7)+.57*exp(-d.x*188.-d.y*6.);
          streak+=.31*exp(-abs(d.y-d.x)*89.-r*8.);
          vec3 flare=tint*veil+mix(tint,vec3(1.),.8)*(core+.86*streak);
          flare+=.082*spectrum(r,.046)*direct;
          gl_FragColor=vec4(flare,strength*(1.-smoothstep(.64,1.,r)));
        } else {
          // Dispersion increases with the distance travelled through haze.
          // Pull the outer wavelengths apart only on the narrow bright facet.
          d.x/=radius;
          float haze=exp(-d.x*d.x*3.8)*.59+.53*exp(-d.x*d.x*23.);
          float split=d.y*(.013+.02*direct);
          vec3 edge=(d.x-.37+vec3(-split,0.,split))*22.;
          vec3 facet=.13*exp(-edge*edge)+.18*exp(-d.x*64.);
          float fade=(1.-smoothstep(.54,1.,d.y))/(1.+.64*d.y);
          fade*=1.-smoothstep(.82,1.,d.x);
          gl_FragColor=vec4(tint*(haze+facet),strength*fade);
        }
      }
    `,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(2, 2), material, count * 3)
  mesh.frustumCulled = false
  // A seat the upper pair should find, in world coordinates, and how firmly.
  const focus = { point: new T.Vector3(), weight: 0 }

  function update(studio: boolean, reduced: boolean, stretch: number) {
    const { cue, calm } = lights
    mesh.visible = cue.w > 0 && !reduced
    if (!mesh.visible) {
      power.fill(0)
      return
    }
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1
      const row = Math.floor(i / 2)
      const lamp = source[i]
      const phase = cue.x * (0.73 + row * 0.09) + cue.y * 0.19 + 1.18 * row + side * 0.35
      if (row === 3) {
        if (studio) lamp.set(side * 8.54, 8.6, 1.34)
        else lamp.set(side * 12.8, 1.2 + 7 * 0.914, -0.56)
      } else if (studio) {
        if (row === 0) lamp.set(side * 9.57, 1.86, 1.38)
        else lamp.set(side * (row === 1 ? 5.41 : 3.24), 9.58, 0.27)
      } else if (row < 2) lamp.set(side * 8.76, 1.2 + (row ? 6 : 2) * 0.914, 0.16)
      else lamp.set(side * 1.63, 9.8, 0.06)
      lamp.y *= stretch
      // Aim across actual seats, not at the camera. Moving seats changes
      // which lamps face the spectator and when they pass through the beam.
      if (row === 3) {
        aimAt[i].set(side * (5.1 + 2.9 * Math.sin(phase)), -0.55, 6.4 + Math.cos(phase))
      } else {
        // Stagger the upper sweeps in elevation to reach the rear seats
        // and balcony, while the low pair stays at eye level in the pit.
        const x = side * ((row === 1 ? 3.25 : 0.6) + (row ? 3.9 : 5.1) * Math.sin(phase))
        const height = row === 2 ? 2.6 : row === 1 ? 0.85 : -0.84
        const y = height + (row ? 3.25 : 1.4) * Math.sin(phase * 1.3 + row + side * 0.4)
        aimAt[i].set(x, y, 15 + 2 * Math.sin(phase * 0.6))
      }
      const found = row === 1 ? focus.weight : 0
      if (found > 0) aimAt[i].lerp(focus.point, found)
      aimAt[i].sub(lamp).normalize()
      power[i] =
        cue.w *
        (studio ? 0.57 : 1) *
        (1 - 0.26 * calm) *
        (0.74 + 0.22 * Math.cos(phase * 2) + 0.32 * cue.z) *
        (1 + 0.5 * found)
    }
  }
  return { mesh, uniforms, update, focus }
}
