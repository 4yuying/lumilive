import { spatialLight } from './spatial-light.ts'
import * as THREE from 'three'
import type { Cheer, Member } from './room'
import { houseColor } from './penlight-colors'
import type { ShowLights } from './cues'
import { audienceLight, houseUniforms, type houseBeams } from './house-beams'

type Ring = [height: number, width: number, depth?: number, z?: number]
const tubeRadius = 0.03

// Small continuous cross-sections keep the distant silhouettes inexpensive.
// The joints and light sticks are posed in the vertex shader.
function silhouette(arm: boolean) {
  const positions: number[] = []
  const parts: number[] = []
  const indices: number[] = []
  function loft(part: number, sides: number, rows: Ring[], x = 0) {
    for (const [k, [y, w, d = w, z = 0]] of rows.entries()) {
      const start = parts.length
      for (let i = 0; i < sides; i++) {
        const a = (i * Math.PI * 2) / sides
        positions.push(x + Math.sin(a) * w, y, z + Math.cos(a) * d)
        parts.push(part)
        if (k) {
          const a = start + i
          const b = start + ((i + 1) % sides)
          indices.push(a - sides, b - sides, a, b - sides, b, a)
        }
      }
    }
  }
  if (!arm) {
    // Shoulders, collar, neck, jaw and ears, and a swept-back hair silhouette.
    loft(0, 10, [
      [-1.25, 0.254, 0.17],
      [-0.7, 0.278, 0.169],
      [-0.53, 0.303, 0.16],
      [-0.435, 0.278, 0.132],
      [-0.372, 0.16, 0.114],
      [-0.353, 0.117, 0.115],
      [-0.365, 0.096],
    ])
    loft(1, 6, [
      [-0.41, 0.104],
      [-0.22, 0.103],
    ])
    loft(1, 8, [
      [-0.346, 0.046, 0.049, -0.083],
      [-0.303, 0.096, 0.124, -0.063],
      [-0.23, 0.134, 0.16, -0.026],
      [-0.156, 0.147, 0.174, -0.021],
      [-0.08, 0.12, 0.146],
      [-0.036, 0.03],
    ])
    for (const s of [-1, 1]) {
      loft(
        1,
        5,
        [
          [-0.258, 0.01],
          [-0.227, 0.025, 0.031],
          [-0.176, 0.022, 0.034],
          [-0.161, 0.006],
        ],
        0.14 * s,
      )
    }
    loft(2, 13, [
      [-0.319, 0.052, 0.056, 0.042],
      [-0.284, 0.104, 0.097, 0.03],
      [-0.23, 0.143, 0.138, 0.024],
      [-0.168, 0.16, 0.172, 0.01],
      [-0.108, 0.158, 0.177],
      [-0.055, 0.138, 0.15],
      [-0.012, 0.085, 0.109],
      [0.003, 0.035, 0.049],
      [0.006, 0.0001],
    ])
  } else {
    // Mirror the same arm at the other shoulder during applause.
    loft(0, 7, [
      [-0.084, 0.01],
      [-0.03, 0.079],
      [0.046, 0.087],
      [0.196, 0.079],
      [0.213, 0.076],
      [0.21, 0.058],
    ])
    loft(1, 6, [
      [0.17, 0.061],
      [0.365, 0.055],
      [0.409, 0.057],
      [0.53, 0.062],
      [0.752, 0.039],
      [0.815, 0.043],
    ])
    loft(3, 6, [
      [0.72, 0.019],
      [0.726, 0.028],
      [0.973, 0.029],
      [0.991, 0.034],
      [1, 0.023],
    ])
    loft(1, 7, [
      [0.793, 0.041, 0.048],
      [0.827, 0.052, 0.055],
      [0.848, 0.057, 0.059],
      [0.858, 0.054, 0.057],
      [0.877, 0.058, 0.06],
      [0.901, 0.054, 0.055],
      [0.918, 0.047, 0.052],
      [0.933, 0.02, 0.024],
    ])
    loft(
      1.25, // Thumb. Uncurl it separately from the palm.
      5,
      [
        [0.846, 0.025, 0.025],
        [0.909, 0.034, 0.025],
        [0.935, 0.017, 0.021],
      ],
      -0.03,
    )
    loft(4, 8, [
      [0.987, 0.028],
      [1, tubeRadius],
      [1.604, tubeRadius],
      [1.613, 0.024],
      [1.616, 0.001],
    ])
  }
  // Keep the individual fingers out of the draw range while holding a stick.
  const gripCount = indices.length
  if (arm) {
    for (const [i, tip] of [1.002, 1.014, 1, 0.977].entries()) {
      const z = (1.5 - i) * 0.025
      loft(
        1.375,
        5,
        [
          [0.891, 0.021, 0.015, z],
          [tip - 0.02, 0.016, 0.013, z * 1.1],
          [tip, 0.007, 0.008, z * 1.15],
        ],
        -0.008,
      )
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('part', new THREE.Float32BufferAttribute(parts, 1))
  geo.setIndex(indices)
  geo.setDrawRange(0, gripCount)
  geo.computeVertexNormals()
  return geo
}

const pose = /* glsl */ `
  ${spatialLight}
  uniform float seconds;
  uniform float beat;
  uniform vec2 follow;
  uniform vec3 reactions;
  uniform mat3 grade;
  uniform vec4 sticks;
  uniform float movement;
  uniform float applause;
  uniform float subjective;
  uniform float energy;
  uniform float level;
  uniform float calm;
  uniform float sideSeating;
  uniform float screenHalfWidth;
  attribute vec4 seat;
  attribute vec4 traits;
  attribute vec4 stick;
  attribute vec2 action;
  varying vec3 lightTint;

  #ifdef BLOOM
    uniform float starAge;
    varying vec2 glow;
    varying float halfLength;
    varying float sparkle;
  #else
    ${houseUniforms}
    ${audienceLight}
    attribute float part;
    varying float surface;
    varying vec3 normalOut;
    varying vec3 towardsEye;
    varying vec3 localPoint;
    varying float seed;
    varying float reflected;
  #endif

  mat2 rot(float a) {
    return mat2(cos(a),sin(a),-sin(a),cos(a));
  }

  void main() {
    float r = traits.x;
    float s = traits.y;
    float side = traits.z;
    #ifdef SECOND
      side = -side;
    #endif
    float age = seconds - action.x;
    float cheer = (1.-smoothstep(.25, 1.75, age)) * step(0., age);
    // Light travels from the stage towards the back of the room over four
    // beats. Neighbouring rows raise their arms together with individual lag.
    float delay = .43*seat.z + .18*abs(seat.x);
    float front = .5+.5*cos(beat*1.5708 - delay*1.7 + .37*r);
    float crest = front*front*front*movement;
    // All rows turn together. The back reacts a few hundredths of a
    // beat later. The four-beat light ripple is independent of the arms.
    float lag = (.045 + .007*seat.z + .065*s + .027*sin(seat.x*.55)) * (1.-.53*follow.x);
    float phase = beat*3.14159 - lag;
    float pulse = cos(phase*2.);
    float ripple = 1.-smoothstep(.04,.29,abs(reactions.x-.055*abs(cameraPosition.z-seat.z)-.016*abs(seat.x)));
    float lift = (.095*ripple + .075*reactions.z)*(1.-.32*calm);
    float bounce = movement * (.017*pulse + (.026+.025*energy)*crest + .05*follow.y + .055*cheer + lift);
    vec3 origin = seat.xyz + vec3(-(.025+.018*r)*cos(phase)*movement, bounce, 0.);
    // On short, wide displays the stage reaches the bottom edge. Bank the
    // side sections up and leave the middle aisle below the curved deck.
    if (sideSeating>.5) {
      float distanceScale = max(0., 1.-seat.z/cameraPosition.z);
      float lateral = abs(seat.x-cameraPosition.x*seat.z/cameraPosition.z);
      origin.y += 2.13*distanceScale*smoothstep(3.1,7.6,lateral/max(.01,distanceScale));
    }
    vec3 p = position;
    mat2 yaw = rot(traits.w);
    vec3 n = normal;
    float hit = follow.y*(1.-.28*calm);
    float brightness = .94+.18*crest+.08*energy + .18*hit + 2.6*lift - calm*(.14+.09*s);
    // Seats at the wings catch the nearest bank. The centre sees more
    // reflection from the front deck. Personal colours stay independent.
    vec2 bank = vec2(seat.x, 2.2 + smoothstep(0., 6., abs(seat.x)) * 2.);
    vec3 tint = stick.w>1. ? stick.rgb : max(vec3(0.),rigLight(stick.rgb,grade*stick.rgb,bank));
    if(stick.w<=1.) tint=mix(tint,vec3(1.,.34,.68),.57*reactions.y*(.6+.4*front));
    if(sticks.w>.5) tint=sticks.w>1.5 ? mix(vec3(.20,.55,1.),vec3(.68,.35,1.),s) : sticks.rgb;
    float lamp = 1.-smoothstep(.0,.8,applause);
    lightTint = tint * (stick.w*brightness + .41*cheer)*lamp;

    #ifdef ARM
      // Compensate for the mirrored arm mesh so both hands swing in
      // the same world direction. Vary reach and grip, never tempo.
      float sway = side*cos(phase)*(.85+.15*s)*(1.-.22*calm);
      float lean = sin(phase+.06*s);
      float accent = cheer * movement * sin(beat*6.283 + action.y*1.57);
      float raised = (1.-cheer*movement*.78) * (.53 - .09*pulse + .61*pow(r,4.) - .16*crest - .14*hit - lift*1.6);
      // Shoulder, elbow and wrist angles in front and side elevation.
      vec3 swing = vec3(-.17 + .15*sway - s*.16, .14 + .27*sway - .07*s,
                        .06 + sway*(.32 + .18*s) + .07*side*lean + accent*.32);
      vec3 tilt = vec3(raised*.83-.21, -raised*.96 + .05*lean, -.20 - raised*.45 + .26*lean);
      float len = .46 + .136*s + .095*step(1.01,stick.w);
      vec3 base = vec3(.215,-.441,.0);
      // Fans on the wings can reach higher. Project each shoulder through
      // the viewer's eye to find the actual corner of the broadcast.
      vec3 pivot = base;
      pivot.x *= side;
      pivot.xz = yaw * pivot.xz;
      pivot = origin + modelMatrix[3].xyz + seat.w * pivot;
      float depth = 1. - pivot.z / cameraPosition.z;
      float line = pivot.x - cameraPosition.x * pivot.z / cameraPosition.z;
      float edge = abs(line) - screenHalfWidth * depth;
      float sideSeat = smoothstep(-.28,.86,edge);
      if (subjective > .5) {
        float dist = max(.1,cameraPosition.z - origin.z);
        float close = 1.-smoothstep(1.3,4.0,dist);
        float upstroke = .5 + .5*pulse;
        float reach = mix(.36,.12,sideSeat) + close*.14 - .12*upstroke - .073*hit;
        len = mix(.405,.485,sideSeat) + s*.079;
        tilt = vec3(-.18 - reach*1.65 - .35*raised, -.14 - .47*raised-.24*reach, -.13 - .31*raised);
        swing.z = .05+sway*(.34+.17*s)+.075*side*lean+accent*.24;
      }
      #ifdef SECOND
        swing = vec3(-.04,.06,0.);
        tilt = vec3(-2.97,-.36,-.22);
        lamp = 0.;
        lightTint = vec3(0.);
      #endif
      float gap = 0.;
      if (applause > 0.) {
        // A shared tempo for each pair of hands, with a brief pause on
        // contact. Leave just enough room on each side for the open palms.
        gap = max(0., 1.09*abs(sin(seconds*(7.8+2.6*s)+r*6.283))-.09);
        float reach = .0395 + (.13+.05*r)*gap;
        float elbowX = base.x + .4*sin(.065);
        swing = mix(swing,vec3(-.065,asin((elbowX-reach)/.4),.052-.19*gap),applause);
        tilt = mix(tilt,vec3(-.72-.42*r-.08*gap,-.10,-.14-.11*s),applause);
      }
      mat2 shoulder = rot(swing.x), elbow = rot(swing.y), wrist = rot(swing.z);
      mat2 bend = rot(tilt.x), fore = rot(tilt.y), pitch = rot(tilt.z);
      vec3 upper = vec3(0.,.4,0.);
      upper.xy = shoulder * upper.xy;
      upper.yz = bend * upper.yz;
      vec3 lower = vec3(0.,.4,0.);
      lower.xy = elbow * lower.xy;
      lower.yz = fore * lower.yz;
      vec3 v = vec3(0.,1.,0.);
      v.xy = wrist * v.xy;
      v.yz = pitch * v.yz;
      #ifdef BLOOM
        halfLength = .5*len;
        glow = position.xy * vec2(.30, halfLength+.30);
        p = base + upper + lower + v*(.1+(.1+halfLength)*lamp);
      #else
        if (position.y < .4) {
          p.xy = shoulder*p.xy;
          p.yz = bend*p.yz;
          n.xy = shoulder*n.xy;
          n.yz = bend*n.yz;
          p += base;
        } else if (position.y < .80 && part<2.5) {
          p.y -= .4;
          p.xy = elbow*p.xy;
          p.yz = fore*p.yz;
          n.xy = elbow*n.xy;
          n.yz = fore*n.yz;
          p += base + upper;
        } else {
          p.y -= .8;
          if (part>2.5) {
            if (position.y >= 1.) p.y = .20 + (position.y-1.)*len/.616;
            p = mix(vec3(0.,.1,0.),p,lamp);
          } else if (part>1.3) {
            p = mix(vec3(0.,.09,0.),p,applause);
            p.x += (.14*gap)*p.z;
          } else if (applause>0.) {
            // The thumb opens out behind the palm as the fingers unfold.
            if (part>1.1) p += vec3(.022,.016,.063)*applause;
            float thickness = 1.-.385*applause;
            p.x *= thickness;
            n.x /= thickness;
          }
          p.xy = wrist*p.xy;
          p.yz = pitch*p.yz;
          n.xy = wrist*n.xy;
          n.yz = pitch*n.yz;
          p += base + upper + lower;
        }
      #endif
      // Find a plane through the viewer and the lower screen corner. It
      // faces up for the middle seats and inward for the wings. Rotate the
      // entire arm about its shoulder before the tip crosses that plane.
      // Both opaque geometry and the light halo use the same rigid pose.
      if (lamp > 0. && depth > 0. && edge < 1.85) {
        float k = smoothstep(-.34,.51,edge);
        float corner = sign(line) * screenHalfWidth;
        vec3 inward = vec3(-sign(line)*k, 1.-k, 0.);
        inward.z = (inward.x*(corner-cameraPosition.x) - inward.y*cameraPosition.y) / cameraPosition.z;
        inward = normalize(inward);
        float room = dot(inward,vec3(corner,0.,0.)-pivot)/seat.w;
        float clearance = .04 + .06*r + .054*raised;
        inward.xz = rot(-traits.w) * inward.xz;
        inward.x *= side;
        vec3 tip = upper + lower + v*(.1+(.1+len)*lamp);
        float height = dot(inward,tip);
        float over = height + clearance - room;
        if (room > .0 && over > -.12) {
          vec3 tangent = tip - inward*height;
          float span = max(.0001,length(tangent));
          tangent /= span;
          // Ease into the turn, with no stop or stretch at the apex.
          float offset = over >= .12 ? over : (over+.12)*(over+.12)/.48;
          float target = height - offset*lamp;
          float radius2 = dot(tip,tip);
          float extension = sqrt(max(0.,radius2-target*target));
          float c = (height*target+span*extension)/radius2;
          float d = (height*extension-span*target)/radius2;
          mat3 basis = mat3(inward,tangent,cross(inward,tangent));
          mat3 turn = basis * mat3(c,d,0., -d,c,0., 0.,0.,1.) * transpose(basis);
          p = base + turn*(p-base);
          v = turn*v;
          n = turn*n;
        }
      }
      p.x *= side;
      n.x *= side;
      v.x *= side;
      v.xz = yaw * v.xz;
    #else
      if (part > .5) {
        if (part>1.5) {
          float a = atan(p.x,p.z);
          float lengthMask = smoothstep(.1,.30,-p.y);
          float fullness = smoothstep(.52,.89,s);
          float curl = sin(16.*a+4.*s) * .005 + sin(a*7.+r*4.)*.006;
          p.xz *= 1. + curl*5. + .07*s + fullness*lengthMask*.59;
          p.z += fullness*lengthMask*.084;
          p.y += curl - lengthMask*(.025*sin(5.*a)+fullness*.201);
          p.x += (.019-.04*r)*smoothstep(-.19,0.,p.y);
        }
        mat2 look = rot(.2*sin(8.*s+seconds*1.37)*movement + .25*r-.125);
        p.xz = look*p.xz;
        n.xz = look*n.xz;
      }
    #endif
    p.xz = yaw * p.xz;
    n.xz = yaw * n.xz;
    p = origin + p*seat.w;

    #ifdef BLOOM
      vec3 eye = normalize(cameraPosition-p-modelMatrix[3].xyz);
      vec3 across = normalize(cross(v,eye));
      // Keep the bloom just in front of the tube at every spectator scale.
      p += seat.w*lamp*(glow.x*across + glow.y*v + eye*(${tubeRadius}+.003));
      // A star travels from the nearest rows towards the stage. Use the
      // same tip, direction and depth test as the real moving penlight.
      float local = starAge - (.084*abs(cameraPosition.z-seat.z)+.8*r+.035*abs(seat.x));
      sparkle = smoothstep(0.,.28,local)*(1.-smoothstep(.28,.98,local))*step(.61,s);
    #else
      surface = part;
      seed = s;
      reflected = (.7*crest + energy*.5)*level + 1.8*illumination(p+modelMatrix[3].xyz);
      towardsEye = cameraPosition-p-modelMatrix[3].xyz;
      normalOut = n;
      localPoint = position;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
  }
`

const shade = /* glsl */ `
  uniform mat3 grade;
  uniform float calm;
  uniform float applause;
  varying vec3 lightTint;
  varying float surface;
  varying vec3 normalOut;
  varying vec3 towardsEye;
  varying vec3 localPoint;
  varying float seed;
  varying float reflected;
  void main() {
    vec3 n = normalize(normalOut);
    vec3 eye = normalize(towardsEye);
    float facing = max(0.,dot(n,eye));
    vec3 color;
    if (surface>3.5) {
      float center = smoothstep(.28,.87,facing);
      color = lightTint * (.82 + .15*center) + vec3(.46,.49,.55)*center*(1.-.32*calm);
    } else {
      float rim = pow(1.-facing, 2.3);
      float key = max(0.,dot(n,normalize(vec3(-.23,.67,-.78))));
      float beam = pow(max(0.,n.y),3.);
      vec3 wash = max(vec3(0.),grade*mix(vec3(.12,.44,1.), vec3(.69,.23,1.), .5+.48*n.x));
      color = vec3(.014,.017,.048) + seed*vec3(.011,.012,.023);
      float spec = 1.;
      if (surface<.5) {
        color *= .6 + .7*seed;
        spec = .62;
      } else if (surface<1.5) {
        color += vec3(.042,.019,.018) + vec3(.085,.044,.061)*beam;
        #ifdef ARM
          color += lightTint*.32*smoothstep(.76,.987,localPoint.y);
          // A soft stage rim keeps the palms readable once the lamps go out.
          color += (wash + vec3(.26,.14,.12)) * applause * smoothstep(.39,.87,localPoint.y)
                   * (.098 + .26*rim + .13*beam);
        #endif
      } else if (surface<2.5) {
        float a = atan(localPoint.x,localPoint.z);
        float strands = sin(a*69.+60.*localPoint.y+7.*seed);
        spec = .85 + .14*strands;
        color += vec3(.057,.068,.131)*pow(beam,3.)*spec;
      } else {
        color += vec3(.055,.039,.092);
      }
      color += wash*(.04*beam + .28*key + .13*rim)*spec;
      color += lightTint*(.072*rim + .068*beam);
      color += mix(wash,lightTint,.45)*(.22*key + .25*rim + .13*beam)*reflected*spec;
    }
    gl_FragColor = sRGBTransferEOTF(vec4(color,1.));
    #include <colorspace_fragment>
  }
`

// A per-stick billboard shades a capsule in world units. Depth testing hides
// the glow of sticks behind heads without a full-screen bloom pass.
const bloom = /* glsl */ `
  uniform float calm;
  varying vec3 lightTint;
  varying vec2 glow;
  varying float halfLength;
  varying float sparkle;
  void main() {
    const float tube = ${tubeRadius};
    float d = length(vec2(glow.x,max(0.,abs(glow.y)-halfLength+.8*tube)));
    float halo = (.48*exp(-d*30.) + .12*exp(-d*11.))*(1.-smoothstep(.2,.3,d));
    float f = fwidth(d)*.5;
    float core = 1.-smoothstep(.40*tube-f,.64*tube+f,d);
    vec3 tint = (lightTint*halo + vec3(.22,.24,.29)*core)*(1.-.25*calm);
    if(sparkle>0.){
      vec2 rays=abs(glow-vec2(0.,halfLength-.014));
      float radius=length(rays);
      float star=exp(-rays.x*rays.y*810.-radius*9.)*(1.-smoothstep(.15,.29,radius));
      tint+=(lightTint*.61+vec3(.8,.85,1.))*star*sparkle;
    }
    gl_FragColor = sRGBTransferEOTF(vec4(tint,min(1.,halo+core)));
    #include <colorspace_fragment>
  }
`

export function createCrowd(house: ReturnType<typeof houseBeams>) {
  const root = new THREE.Group()
  const uniforms = {
    ...house.uniforms,
    follow: { value: new THREE.Vector2() },
    reactions: { value: new THREE.Vector3(3, 0, 0) },
    seconds: { value: 0 },
    beat: { value: 0 },
    movement: { value: 1 },
    applause: { value: 0 },
    sticks: { value: new THREE.Vector4(0, 0, 0, 0) },
    subjective: { value: 0 },
    energy: { value: 0 },
    level: { value: 1 },
    calm: { value: 1 },
    starAge: { value: 5 },
    sideSeating: { value: 0 },
    screenHalfWidth: { value: 8 },
  }
  let state = 574829
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const positions: number[] = []
  const traits: number[] = []
  const lights: number[] = []
  const heads: THREE.Vector3[] = []
  const seats: number[] = []
  for (let row = 0; row < 26; row++) {
    for (let col = -36; col <= 36; col++) {
      const x = (col + 0.5 * (row % 2)) * 0.606 + (rand() - 0.5) * 0.159
      const stature = (rand() - 0.5) * 0.092
      const z = 5.33 + row * 0.7 + (rand() - 0.5) * 0.19
      // A shallow rake lets the spectator see between the heads in the next row.
      const y = -1.13 + stature + (row - 13) * 0.025
      if (Math.abs(x) < 5.3 && z >= 10 && z < 21.4) seats.push(heads.length)
      heads.push(new THREE.Vector3(x, y, z))
      positions.push(x, y, z, 0.936 + 0.123 * rand())
      traits.push(rand(), rand(), rand() > 0.62 ? -1 : 1, -Math.atan2(x, z) * 0.84 + (rand() - 0.5) * 0.33)
      const tint = new THREE.Color(houseColor(rand())).convertLinearToSRGB()
      lights.push(tint.r, tint.g, tint.b, 0.69 + rand() * 0.31)
    }
  }
  // Keep player seats near the stage and inside the audience camera's field of view.
  seats.sort((a, b) => {
    const score = (v: THREE.Vector3) => Math.abs(v.x) * 1.25 + Math.abs(v.z - 15.1)
    return score(heads[a]) - score(heads[b])
  })
  seats.length = 240
  // Share one compact buffer across the body, arm, and glow passes. Only
  // rebuild it after the camera moves or the room changes, never per beat.
  const records = heads.map(
    (_, i) =>
      new Float32Array([
        ...positions.slice(i * 4, i * 4 + 4),
        ...traits.slice(i * 4, i * 4 + 4),
        ...lights.slice(i * 4, i * 4 + 4),
        -100,
        0,
      ]),
  )
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(heads.length * 14), 14)
  buffer.setUsage(THREE.DynamicDrawUsage)
  const attributes = {
    seat: new THREE.InterleavedBufferAttribute(buffer, 4, 0),
    traits: new THREE.InterleavedBufferAttribute(buffer, 4, 4),
    stick: new THREE.InterleavedBufferAttribute(buffer, 4, 8),
    action: new THREE.InterleavedBufferAttribute(buffer, 2, 12),
  }
  const passes: THREE.InstancedBufferGeometry[] = []

  function batch(source: THREE.BufferGeometry, pass: 'body' | 'arm' | 'second' | 'halo') {
    const arm = pass !== 'body'
    const halo = pass === 'halo'
    const geo = new THREE.InstancedBufferGeometry()
    passes.push(geo)
    geo.index = source.index
    geo.attributes = { ...source.attributes, ...attributes }
    geo.instanceCount = heads.length
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: pose,
      fragmentShader: halo ? bloom : shade,
      defines: { ...(arm && { ARM: 1 }), ...(halo && { BLOOM: 1 }), ...(pass === 'second' && { SECOND: 1 }) },
      side: arm ? THREE.DoubleSide : THREE.FrontSide,
      transparent: halo,
      depthWrite: !halo,
      ...(halo && {
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        forceSinglePass: true,
      }),
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    root.add(mesh)
    return mesh
  }
  batch(silhouette(false), 'body')
  const arm = silhouette(true)
  const firstArm = batch(arm, 'arm')
  const secondArm = batch(arm, 'second')
  secondArm.visible = false
  const glow = batch(new THREE.PlaneGeometry(2, 2), 'halo')

  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  const projected = new THREE.Vector3()
  const viewerSeats = new Set(seats)
  const previous = new THREE.Frustum()
  let eye: THREE.Vector3
  let dirty = true
  let hiddenSeat = -1
  function updateVisible(camera?: THREE.Camera) {
    if (camera) {
      eye = camera.position
      camera.updateWorldMatrix(true, false)
      root.updateWorldMatrix(true, false)
      projection
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(root.matrixWorld)
    } else projection.identity()
    if (camera) {
      frustum.setFromProjectionMatrix(projection)
      // Keep the exact projection for speech bubbles. The spare 20 cm in
      // the cull radius lets small head movements reuse the instance buffer.
      // All seat centres are within 33 m of the local origin.
      if (
        !dirty &&
        frustum.planes.every((plane, i) => {
          const cached = previous.planes[i]
          return (
            Math.abs(plane.constant - cached.constant) + 33 * plane.normal.distanceTo(cached.normal) < 0.2
          )
        })
      )
        return
      previous.copy(frustum)
    }
    const radius = uniforms.sideSeating.value ? 4.2 : 2.05
    let count = 0
    for (let i = 0; i < heads.length; i++) {
      if (hiddenSeat === i) continue
      if (hiddenSeat >= 0 && heads[i].z > heads[hiddenSeat].z - 0.42) continue
      // Include the sweep of the arm and the glow beyond the tip.
      if (camera && frustum.planes.some((plane) => plane.distanceToPoint(heads[i]) < -radius)) continue
      buffer.array.set(records[i], count * 14)
      count++
    }
    for (const geo of passes) geo.instanceCount = count
    buffer.needsUpdate = true
    dirty = false
  }
  updateVisible()

  // Match the shader's raised side rows when locating both cheers and chat.
  // The viewer's own seat always uses its original, unprojected height.
  function seatPoint(index: number, point: THREE.Vector3) {
    point.copy(heads[index])
    if (uniforms.sideSeating.value && eye && point.z < eye.z) {
      const depth = 1 - point.z / eye.z
      const offset = Math.abs(point.x - (eye.x * point.z) / eye.z)
      point.y += 2.13 * depth * THREE.MathUtils.smoothstep(offset / Math.max(0.01, depth), 3.1, 7.6)
    }
    return point
  }

  return {
    root,
    count: heads.length,
    set sideSeating(value: boolean) {
      if (!!uniforms.sideSeating.value === value) return
      uniforms.sideSeating.value = value ? 1 : 0
      dirty = true
    },
    update(
      seconds: number,
      lights: ShowLights,
      reduced: boolean,
      camera: THREE.Camera,
      screenHalfWidth: number,
    ) {
      const { cue, calm } = lights
      uniforms.sticks.value.copy(lights.sticks)
      uniforms.follow.value.copy(lights.sync)
      uniforms.reactions.value.copy(lights.reactions)
      uniforms.calm.value = calm
      uniforms.starAge.value = Math.min(lights.burstAge, 5)
      uniforms.energy.value = cue.z
      uniforms.level.value = cue.w
      uniforms.screenHalfWidth.value = screenHalfWidth
      uniforms.seconds.value = seconds
      uniforms.beat.value = cue.y
      uniforms.movement.value = reduced ? 0 : 1
      uniforms.applause.value = reduced ? 0 : lights.applause
      secondArm.visible = uniforms.applause.value > 0
      firstArm.geometry.setDrawRange(0, secondArm.visible ? Infinity : arm.drawRange.count)
      glow.visible = uniforms.applause.value < 0.8
      updateVisible(camera)
    },
    setViewer(seat: number | null) {
      const index = seat ? seats[seat - 1] : -1
      if (index === hiddenSeat) return
      hiddenSeat = index
      uniforms.subjective.value = seat ? 1 : 0
      dirty = true
    },
    setMembers(members: Member[]) {
      for (const i of seats) records[i].set(lights.slice(i * 4, i * 4 + 4), 8)
      for (const member of members) {
        const i = seats[member.seat - 1]
        if (i === undefined) continue
        const tint = new THREE.Color(member.color).convertLinearToSRGB()
        records[i].set([tint.r, tint.g, tint.b, 1.23], 8)
      }
      dirty = true
    },
    cheer(seat: number, kind: Cheer) {
      const i = seats[seat - 1]
      if (i === undefined) return
      records[i][12] = uniforms.seconds.value
      records[i][13] = ['wave', 'heart', 'clap', 'star'].indexOf(kind)
      dirty = true
    },
    getPosition(seat: number) {
      return heads[seats[seat - 1] ?? seats[0]].clone()
    },
    cheerPosition(seat: number) {
      return seatPoint(seats[seat - 1] ?? seats[0], new THREE.Vector3())
    },
    // Pin a remark to a visible virtual neighbour, never another guest's seat.
    // Reuse that head as the camera moves, until it leaves the speaker's lane.
    speaker(x: number, y: number, previous?: number) {
      function project(index: number) {
        if (hiddenSeat >= 0 && heads[index].z > heads[hiddenSeat].z - 0.42) return Infinity
        seatPoint(index, projected).applyMatrix4(projection)
        if (Math.abs(projected.z) > 1) return Infinity
        return (projected.x - x) ** 2 + (projected.y - y) ** 2
      }
      let index = previous ?? -1
      if (index < 0 || project(index) > 0.085) {
        let best = Infinity
        index = -1
        for (let i = 0; i < heads.length; i++) {
          if (viewerSeats.has(i)) continue
          const distance = project(i)
          if (distance < best) {
            best = distance
            index = i
          }
        }
        if (index < 0) return
        project(index)
      }
      return { index, x: projected.x, y: projected.y }
    },
  }
}
