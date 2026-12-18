import { spatialLight } from './spatial-light.ts'
import * as T from 'three'
import { houseOptics, type houseBeams } from './house-beams.ts'

// A shallow thrust between the stage plane (z=0) and the front row (z=5).
// The top, the bevel and two risers share a continuous strip of LEDs.
export function stageApron(cue: T.Vector4, house: ReturnType<typeof houseBeams>['uniforms']) {
  const width = 46
  const divisions = 184 + 2
  const profile = [
    // fraction of depth, height, distance along the material
    // Sample moving glints along the deck in the vertex shader.
    ...Array.from({ length: 13 }, (_, index) => {
      const t = index / 12
      return [0.89 * t, 0.016 - 0.136 * t, 0.29 * t]
    }),
    [0.9, -0.18, 0.37],
    [0.9, -0.4, 0.6],
    [1, -0.4, 0.73],
    [1, -0.5, 0.8],
    [1, -0.86, 1],
    // The dark stage skirt screens the backstage glow from the audience pit.
    [1, -3.4, 2.2],
  ]
  const geometry = new T.PlaneGeometry(1, 1, divisions, profile.length - 1)
  const positions = geometry.getAttribute('position')
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i <= divisions; i++) {
    // Extend the straight ends to the outer wall without stretching the
    // bowed runway or adding subdivisions to the centre of the stage.
    const x = i === 0 ? -50 : i === divisions ? 50 : ((i - 1) / (divisions - 2) - 0.5) * width
    const arc = 1 - T.MathUtils.smoothstep(Math.abs(x), 0, 10.5)
    for (const [row, [depth, y, v]] of profile.entries()) {
      const index = row * (divisions + 1) + i
      positions.setXYZ(index, x, y - 0.21 * arc * depth, 0.05 + (1.55 + 2.72 * arc) * depth)
      uv.setXY(index, x, v)
    }
  }
  const studio = { value: 0 }
  const softenFloor = { value: false }
  const material = new T.ShaderMaterial({
    uniforms: { cue: { value: cue }, ...house, studio, softenFloor },
    side: T.DoubleSide,
    vertexShader: /* glsl */ `
      ${houseOptics}
      varying vec2 deck;
      varying vec3 world;
      varying vec3 reflected;
      vec3 reflections(vec3 p) {
        vec3 light=vec3(0.);
        for(int i=0;i<lampCount;i++) {
          // Reduced motion can start before any cone has been aimed.
          if(power[i]<=0.) continue;
          // The matte deck picks up a broad pool where the beam falls.
          vec3 eye=normalize(cameraPosition-source[i]);
          vec2 delta=p.xz-source[i].xz;
          float depth=max(0.,delta.y);
          float sweep=(delta.x-depth*aimAt[i].x/aimAt[i].z)/(.62+.24*depth);
          float focus=alignment(aimAt[i],eye);
          float pool=(.08+.14*focus)/(1.+sweep*sweep);
          float falloff=smoothstep(-1.4,.13,delta.y)/(1.+.074*source[i].y);
          light+=lampTint(i)*power[i]*pool*falloff;
        }
        return light;
      }
      void main(){
        deck=uv;
        world=(modelMatrix*vec4(position,1.)).xyz;
        reflected=reflections(world);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec4 cue;
      ${spatialLight}
      uniform mat3 grade;
      uniform float studio;
      uniform bool softenFloor;
      varying vec2 deck;
      varying vec3 world;
      varying vec3 reflected;
      void main() {
        // Measure from the lower edge in the screen plane, not along the
        // folded deck. This keeps the falloff in place across viewpoints.
        vec2 foot=vec2(0.);
        float blur=0.;
        if(softenFloor) {
          foot=(world.xy*cameraPosition.z-cameraPosition.xy*world.z)/(cameraPosition.z-world.z);
          float side=max(0.,abs(foot.x)-2.32);
          blur=exp(-side*side*2.4-foot.y*foot.y*10.);
        }
        float x=abs(deck.x), y=deck.y;
        float run=x*.9-cue.y*1.571;
        float chase=.5+.5*cos(run);
        float peak=chase*chase*chase;
        float glow=cue.w*(.18+.63*peak+.26*cue.z);
        float time=cue.w>0. ? cue.x : 0.;
        float spread=.5+.5*cos(x*.5+time*.81);
        vec3 tint=mix(vec3(.32,.2,1.),vec3(.08,.66,1.),spread);
        vec3 base=mix(vec3(.026,.03,.11),vec3(.18,.19,.45),studio);
        // Soften floor joints at the base of the portrait stage.
        float seam=1.-smoothstep(.01,.026+.16*blur,abs(fract(x*1.25+.5)-.5));
        float band=abs(y-.317);
        float trim=abs(y-.78);
        float edge=exp(-band*24.)+.65*exp(-trim*36.);
        vec3 color=base*(.8+.22*spread);
        if(y<.29 || (y>.60 && y<.73)) {
          vec3 floorColor=mix(vec3(.036,.05,.14),vec3(.70,.73,.92),studio);
          color=floorColor+tint*(.04+.10*glow)+reflected*(1.-.4*studio);
          color*=1.-.27*seam/(1.+5.*blur);
          if(y>.60)color*=.62;
        }
        float led=smoothstep(.12,.24,fract(x*2.45))*(1.-smoothstep(.83,.96,fract(x*2.45)));
        float line=1.-smoothstep(.03,.085,abs(y-.475));
        color+=tint*(.26+glow)*edge*1.4 + vec3(1.)*edge*.58;
        color+=(.28+.84*glow)*line*led*mix(tint,vec3(1.),.36);
        // The rim still catches light when the top is hidden at eye level.
        color+=reflected*(.36*exp(-band*10.)+.15*exp(-trim*15.));
        if(blur>.001) {
          // Match the pearl studio floor or the cooler, darker concert deck.
          float light=.5-.5*cos(foot.x*2.5+.18*sin(time));
          vec3 haze=mix(vec3(.56,.54,.71),vec3(.78,.74,.86),light);
          haze=mix(haze,vec3(.72,.69,.82),smoothstep(1.7,2.5,abs(foot.x)));
          haze=mix(haze,vec3(.86,.92,1.),smoothstep(0.,.31,-foot.y));
          haze=mix(vec3(.18,.25,.42)+tint*.21,haze,studio);
          color=mix(color,haze,blur);
        }
        vec3 lit=rigLight(color,grade*color,world.xy);
        float skirt=smoothstep(.82,1.38,y);
        // Light falls away beneath the lower LED to a matte navy surface.
        vec3 shadow=mix(vec3(.032,.034,.062),vec3(.012,.020,.102),smoothstep(1.20,2.2,y));
        vec3 surface=mix(lit,shadow,skirt);
        gl_FragColor=vec4(mix(surface,vec3(.023,.028,.097),smoothstep(23.,34.,x)),1.);
      }
    `,
  })
  const mesh = new T.Mesh(geometry, material)
  return { mesh, studio, softenFloor }
}
