import { spatialLight } from './spatial-light.ts'
import { penlightWave } from './penlight-wave'
import * as T from 'three'
import type { ShowLights } from './cues'
import { spotlights } from './spotlights'

// The camera sees the opposite balconies out of focus behind the singer.
// Bend the tiers gently around the room, leaving the joins at ±81/32 m.
const nightWall = /* glsl */ `
  float rise(float d) { return .016*d*d/(1.+.045*d); }
  vec3 backdrop(float x, float y) {
    float d=max(0.,x-2.53125);
    float h=y-rise(d);
    float sweep=sin(cue.x*.43+.55*x);
    float top=exp(-3.*square(h-8.));
    float stalls=exp(-.52*square(h-4.1));
    float rim=exp(-5.*square(h-2.64));
    float smoke=exp(-.38*square(x-5.2-sweep)*.6-.07*square(y-5.));
    vec3 base=vec3(.004,.009,.023);
    base+=vec3(.07,.145,.206)*(top+stalls)+vec3(.14,.24,.28)*rim;
    base+=vec3(.03,.097,.158)*exp(-square((h-1.)*.83))*(.62+.31*sweep);
    base+=vec3(.03,.073,.104)*smoke*cue.w;
    base+=vec3(.02,.047,.077)*exp(-square((y-13.)*.25));
    base+=vec3(.055,.13,.18)*exp(-29.*abs(y-1.31))*smoothstep(0.,.45,d);
    return base;
  }
`

// The pastel set has a white plinth at 1.35 m, diamond inlays centred
// 0.73 m above the deck and a crossed overhead truss. These all meet z=0.
const lilacWall = /* glsl */ `
  float mark(float distance, float halfWidth) {
    float aa=max(.009,.58*fwidth(distance));
    return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(distance));
  }
  vec3 backdrop(float x, float y) {
    float d=x-8.;
    float bay=abs(mod(d+2.65,5.3)-2.65);
    vec3 pearl=vec3(.958,.97,1.);
    vec3 violet=vec3(.51,.47,.70);
    vec3 wall=mix(vec3(.68,.61,.93),vec3(.91,.96,1.),smoothstep(1.,7.15,y));
    wall+=vec3(.066,.044,.021)*sin(bay*1.18)*sin(y*.69+cue.x*.33);
    float ray=abs(y-2.15-1.20*bay);
    wall+=mark(ray,.02)*.29*(1.-smoothstep(2.,2.6,bay));
    // Star facets and the soft glint around them.
    vec2 star=vec2(bay-1.48,y-4.85);
    wall+=vec3(.32,.23,.22)*(mark(abs(star.x)+abs(star.y)*.6,.15)
          +.35*exp(-dot(star,star)*6.));
    float ceiling=smoothstep(7.07,7.24,y);
    vec3 roof=mix(vec3(.35,.33,.57),vec3(.055,.042,.16),smoothstep(9.,17.,y));
    roof+=vec3(.11,.12,.17)*mark(y-7.57,.64);
    // The bowed fascia meets the top of the 16:9 shot at the outer uprights.
    // Continue its curve and the three recessed lights in wall coordinates.
    float arch=y-8.80-.20*square(min(x,7.1)/7.1);
    float canopy=(1.-smoothstep(7.,7.12,x))*smoothstep(8.45,8.65,y);
    float lens=length(vec2(min(x,abs(x-1.20)),(y-9.045)*2.7));
    vec3 soffit=vec3(.31,.295,.50)+vec3(.075,.075,.10)*exp(-3.5*abs(arch));
    soffit+=.04*mark(arch-.105,.014);
    soffit+=.09*exp(-3.*square(lens));
    soffit=mix(soffit,vec3(.265,.245,.44),mark(lens-.208,.029));
    soffit=mix(soffit,pearl,mark(lens,.182));
    roof=mix(roof,soffit,canopy*(1.-smoothstep(.36,1.20,arch)));
    float crossbar=abs(fract((x-.4)/1.64)-.5)*1.64;
    float band=abs(mod(y-7.7+1.45,2.9)-1.45);
    float brace=max(mark(band-.42,.04),mark(band-abs(crossbar-.41),.036)*mark(band,.40));
    roof=mix(roof,pearl,brace*(1.-smoothstep(8.,16.,y)*.8));
    wall=mix(wall,roof,ceiling);
    wall=mix(wall,pearl,mark(y-7.18,.085));
    // Only the wings carry recessed panels. Repeating them across the
    // centre would leave two chopped rectangles just above the video.
    float col=bay-.018*(y-4.);
    float side=smoothstep(7.2,7.45,x)*(1.-smoothstep(9.06,10.14,y));
    wall=mix(wall,violet,side*(1.-smoothstep(.52,.57,col)));
    wall=mix(wall,vec3(.729,.693,.885)+.029*y/9.,side*(1.-smoothstep(.31,.34,col)));
    wall+=.075*mark(col-.30,.015)*side;
    // At the top edge the two inner supports sit 380 and 405 pixels
    // from centre in the 1280-wide recording. The outer pair frames the wings.
    float inner=min(abs(x-4.75),abs(x-5.0625));
    float outer=min(abs(x-7.10),abs(x-7.40));
    float posts=max(mark(inner,.055),mark(outer,.073));
    // Round off the suspension points in a shallow cove so a cut to
    // a different camera doesn't leave bright white ends at the seam.
    float cove=1.-smoothstep(.015,.24,abs(y-9.));
    float uprights=x<8. ? posts*(1.-.48*cove) : mark(col-.62,.082);
    wall+=.10*cove*exp(-32.*square(min(inner,outer)));
    wall=mix(wall,pearl,(1.-smoothstep(10.14,10.2,y))*uprights);
    if(y<1.38) {
      float stripe=.5+.5*cos(13.1*d);
      wall=mix(vec3(.736,.732,.935),vec3(.804,.801,1.),stripe);
      wall=mix(wall,pearl,smoothstep(.445,.51,y));
      float gem=abs(mod(d+.13,.64)-.32)+abs(y-.73);
      wall=mix(wall,vec3(.6,.65,.8),mark(gem,.128));
      wall=mix(wall,vec3(.78,.90,.99),mark(gem,.098));
      wall-=.1*(mark(y-.50,.023)+mark(y-.98,.018)+mark(y-1.08,.023));
      wall-=.068*mark(d+.35*y-floor(d+.35*y),.035)*mark(y-1.20,.15);
    }
    return wall;
  }
`

export function sessionStage(theme: 'night' | 'lilac', lights: ShowLights): T.Group {
  const group = new T.Group()
  const night = theme === 'night'
  const uniforms = {
    cue: { value: lights.cue },
    grade: { value: lights.grade },
    zones: { value: lights.zones },
    sticks: { value: lights.sticks },
    previousSticks: { value: lights.previousSticks },
    waveProgress: lights.waveProgress,
  }
  const wall = new T.Mesh(
    new T.PlaneGeometry(100, 38).translate(0, 18, 0),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        varying vec2 p;
        void main() {
          p=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 p;
        uniform vec4 cue;
        ${spatialLight}
      uniform mat3 grade;
        float square(float a) { return a*a; }
        ${night ? nightWall : lilacWall}
        void main() {
          float x=abs(p.x);
          vec3 color=backdrop(x,p.y);
          float vignette=max(smoothstep(10.,26.,x),smoothstep(9.,18.,p.y));
          color=mix(color,vec3(.023,.028,.097),vignette);
          gl_FragColor=vec4(rigLight(color,grade*color,p),1.);
        }
      `,
    }),
  )
  wall.name = theme + '-backdrop'
  group.add(wall)
  const beams = spotlights(lights)
  const dots: number[] = []
  // Barrel, lens, rim and suspension rod use one instanced cylinder batch.
  const fixtures: { matrix: T.Matrix4; color: T.Color }[] = []
  const up = new T.Vector3(0, 1, 0)
  function head(x: number, y: number, ceiling: boolean) {
    const front = new T.Vector3(x, y, 0.86)
    const axis = new T.Vector3(-Math.sign(x) * 0.56, ceiling ? -0.6 : 0.38, 1).normalize()
    const radius = night ? 0.134 : ceiling ? 0.44 : 0.35
    function tube(center: T.Vector3, direction: T.Vector3, r: number, length: number, hex: number) {
      const matrix = new T.Matrix4().makeRotationFromQuaternion(
        new T.Quaternion().setFromUnitVectors(up, direction),
      )
      matrix.scale(new T.Vector3(r, length, r)).setPosition(center)
      fixtures.push({ matrix, color: new T.Color(hex).convertLinearToSRGB() })
    }
    const body = front.clone().addScaledVector(axis, -0.33)
    const anchor = ceiling ? (night ? y + 0.5 : 10.16) : 1.31
    const pole = body.clone()
    pole.y = (body.y + anchor) / 2
    tube(pole, up, radius * 0.18, Math.abs(anchor - body.y), night ? 0x293848 : 0xdbdcff)
    tube(body, axis, radius, 0.64, night ? 0x152032 : ceiling ? 0xe3e4ff : 0x746ba4)
    tube(front, axis, radius * 1.02, 0.055, night ? 0x558297 : 0xb5b0e2)
    tube(front.clone().addScaledVector(axis, 0.035), axis, radius * 0.87, 0.035, night ? 0x93e2ff : 0xfffcff)
    dots.push(x, y, 0.95, night ? -0.96 : -1.12)
  }
  for (const side of [-1, 1]) {
    if (night) {
      let seed = side < 0 ? 165 : 372
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (const [y, rows, pitch] of [
        [8, 4, 0.23],
        [5.45, 3, 0.25],
        [3.86, 4, 0.2],
        [2.68, 2, 0.26],
      ]) {
        for (let j = 0; j < rows; j++) {
          for (let x = 2.43; x < 22; x += pitch) {
            const d = x - 81 / 32
            const h = y + (j - rows / 2 + random()) * pitch + (0.016 * d * d) / (1 + 0.045 * d)
            if (random() > 0.25)
              dots.push(side * (x + random() * pitch), h, 0.025 + random() * 0.22, 0.067 + random() * 0.103)
          }
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = side * (night ? 3.44 + i * 2.83 : 10.65 + i * 5.3)
      const y = night ? 6.83 + 0.16 * i : 8.15
      head(x, y, true)
      beams.add(group, x, y, 0.95, Math.PI - side * 0.34, 8, 2.12, 0x91eaff, night ? 0.68 : 0.27, 0.27, x)
      const base = x - side * (night ? 0.35 : 1.23)
      const foot = night ? 1.55 : 1.79
      head(base, foot, false)
      if (!night) head(base + side * 0.88, foot, false)
      beams.add(group, base, foot, 0.95, -side * 0.16, 6, 1.82, 0x9ecfff, night ? 0.37 : 0.28, 0.27, x + 4)
    }
  }
  const rig = new T.InstancedMesh(
    new T.CylinderGeometry(1, 1, 1, 16),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
      varying vec3 color;
      ${spatialLight}
      uniform mat3 grade;
      void main() {
        vec3 n=normalize(mat3(instanceMatrix)*normal);
        float light=.79+.23*max(0.,dot(n,vec3(.2,.63,.75)));
        color=rigLight(instanceColor,grade*instanceColor,instanceMatrix[3].xy)*light;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }
    `,
      fragmentShader: 'varying vec3 color; void main(){gl_FragColor=vec4(color,1.);}',
    }),
    fixtures.length,
  )
  fixtures.forEach(({ matrix, color }, i) => {
    rig.setMatrixAt(i, matrix)
    rig.setColorAt(i, color)
  })
  group.add(rig)
  beams.build()
  // Soft distant penlights and the bloom on the overhead spots share one batch.
  const plane = new T.PlaneGeometry(2, 2)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = plane.index
  geometry.attributes = { ...plane.attributes }
  geometry.setAttribute('bulb', new T.InstancedBufferAttribute(new Float32Array(dots), 4))
  geometry.instanceCount = dots.length / 4
  const bloom = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
      uniform vec4 cue;
      ${spatialLight}
      uniform mat3 grade;
      ${penlightWave}
      attribute vec4 bulb;
      varying vec2 local;
      varying vec3 color;
      varying float lamp;
      void main(){
        local=position.xy;
        vec3 point=bulb.xyz;
        lamp=step(bulb.w,0.);
        float phase=bulb.y*23.+bulb.x*51.;
        float sway=.44*sin(3.141593*cue.y+.6*sin(phase)+bulb.x*.6);
        vec2 offset=local;
        if(lamp<.5) {
          offset.x=local.x*.74+sway*(.56+local.y);
          offset.y*=1.3;
        }
        point.xy+=offset*abs(bulb.w);
        float lit=.69+.29*sin(cue.x*1.3+phase);
        float fade=1.-smoothstep(12.,22.,abs(point.x));
        vec3 led=vec3(.47,.85,1.);
        vec3 tint=rigLight(led,grade*led,bulb.xy);
        if(lamp<.5) {
          // Undo the balcony curve so each row changes together.
          float d=max(0.,abs(bulb.x)-2.53125);
          float tier=bulb.y-.016*d*d/(1.+.045*d);
          vec3 violet=mix(vec3(.20,.55,1.),vec3(.68,.35,1.),fract(phase));
          tint=waveTint(tint,violet,clamp((tier-2.42)/6.04,0.,1.));
        }
        color=tint*fade*mix(lit*(.47+.21*cue.z),.97*cue.w,lamp);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }
    `,
      fragmentShader: /* glsl */ `
      varying vec2 local;
      varying vec3 color;
      varying float lamp;
      void main(){
        float r=dot(local,local);
        float glare=exp(-r*135.)+.39*exp(-r*6.);
        gl_FragColor=vec4(color,mix(exp(-r*4.32),glare,lamp));
      }
    `,
    }),
  )
  bloom.frustumCulled = false
  group.add(bloom)
  return group
}
