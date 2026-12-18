import { spatialLight } from './spatial-light.ts'
import * as THREE from 'three'
import type { Cheer, Member } from './room'
import { houseColor } from './penlight-colors.ts'
import { penlightWave } from './penlight-wave.ts'
import type { ShowLights } from './cues'
import { audienceLight, houseUniforms, type houseBeams } from './house-beams.ts'

type Ring = [height: number, width: number, depth?: number, z?: number]
const tubeRadius = 0.03
const firstRowZ = 5.33
const rowCount = 33
const rowPitch = 17.5 / (rowCount - 1)

// The face and hair are lofted around each spectator's vertical axis. Heads
// are narrower than the 0.6 m seat pitch with room for a raised arm beside them.
export const faceRings: Ring[] = [
  [-0.346, 0.04, 0.043, -0.073],
  [-0.303, 0.084, 0.109, -0.055],
  [-0.23, 0.118, 0.141, -0.023],
  [-0.156, 0.129, 0.153, -0.018],
  [-0.08, 0.106, 0.128],
  [-0.036, 0.026],
]
export const hairRings: Ring[] = [
  [-0.319, 0.046, 0.049, 0.037],
  [-0.284, 0.092, 0.085, 0.026],
  [-0.23, 0.126, 0.121, 0.021],
  [-0.168, 0.141, 0.151, 0.009],
  [-0.108, 0.139, 0.156],
  [-0.055, 0.121, 0.132],
  [-0.012, 0.075, 0.096],
  [0.003, 0.031, 0.043],
  [0.006, 0.0001],
]

// Small continuous cross-sections keep the distant silhouettes inexpensive.
// The joints and light sticks are posed in the vertex shader.
function silhouette(arm: boolean) {
  const positions: number[] = []
  const parts: number[] = []
  const indices: number[] = []
  const compact: number[] = []
  function loft(part: number, sides: number, rows: Ring[], x = 0) {
    // Reuse the full mesh's vertices and normals. Skip alternate sides on
    // clothing and heads, keeping the entire illuminated tube unchanged.
    const segments = part === 4 ? sides : Math.max(4, Math.ceil(sides / 2))
    for (const [k, [y, w, d = w, z = 0]] of rows.entries()) {
      const start = parts.length
      if (k) {
        for (let j = 0; j < segments; j++) {
          const a = start + Math.round(j * sides / segments)
          const b = start + Math.round((j + 1) * sides / segments) % sides
          compact.push(a - sides, b - sides, a, b - sides, b, a)
        }
      }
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
    // The neck fills the collar opening under the narrower head.
    loft(1, 6, [
      [-0.41, 0.096],
      [-0.22, 0.095],
    ])
    loft(1, 8, faceRings)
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
        0.123 * s,
      )
    }
    loft(2, 13, hairRings)
  } else {
    // Mirror the same arm for two-stick fans and for applause.
    loft(0, 7, [
      [-0.084, 0.009],
      [-0.03, 0.067],
      [0.046, 0.074],
      [0.196, 0.067],
      [0.213, 0.065],
      [0.21, 0.049],
    ])
    loft(1, 6, [
      [0.17, 0.052],
      [0.365, 0.047],
      [0.409, 0.048],
      [0.53, 0.053],
      [0.752, 0.033],
      [0.815, 0.037],
    ])
    loft(3, 6, [
      [0.72, 0.019],
      [0.726, 0.028],
      [0.973, 0.029],
      [0.991, 0.034],
      [1, 0.023],
    ])
    loft(1, 7, [
      [0.793, 0.036, 0.042],
      [0.827, 0.045, 0.048],
      [0.848, 0.049, 0.051],
      [0.858, 0.047, 0.049],
      [0.877, 0.05, 0.052],
      [0.901, 0.047, 0.048],
      [0.918, 0.041, 0.045],
      [0.933, 0.017, 0.021],
    ])
    loft(
      1.25, // Thumb. Uncurl it separately from the palm.
      5,
      [
        [0.846, 0.022, 0.022],
        [0.909, 0.029, 0.022],
        [0.935, 0.015, 0.018],
      ],
      -0.027,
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
  const compactGrip = compact.length
  if (arm) {
    for (const [i, tip] of [1.002, 1.014, 1, 0.977].entries()) {
      const z = (1.5 - i) * 0.022
      loft(
        1.375,
        5,
        [
          [0.891, 0.018, 0.013, z],
          [tip - 0.02, 0.014, 0.011, z * 1.1],
          [tip, 0.006, 0.007, z * 1.15],
        ],
        -0.007,
      )
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('part', new THREE.Float32BufferAttribute(parts, 1))
  geo.setIndex(indices)
  geo.setDrawRange(0, gripCount)
  geo.computeVertexNormals()
  // The two arms share this index buffer. Upload only on quality changes.
  const index = geo.getIndex()!
  const full = index.array.slice()
  let reduced = false
  return {
    geo,
    setCompact(enabled: boolean) {
      if (enabled === reduced) return
      reduced = enabled
      index.array.set(enabled ? compact : full)
      index.needsUpdate = true
      geo.setDrawRange(0, enabled ? compactGrip : gripCount)
    },
    get total() {
      return reduced ? compact.length : full.length
    },
  }
}

const pose = /* glsl */ `
  ${spatialLight}
  uniform float seconds;
  uniform float beat;
  uniform vec2 follow;
  uniform vec3 reactions;
  uniform mat3 grade;
  ${penlightWave}
  uniform float movement;
  uniform float applause;
  uniform vec2 handClap;
  uniform float starAge;
  uniform float subjective;
  uniform float energy;
  uniform float level;
  uniform float calm;
  uniform float sideSeating;
  uniform float screenHalfWidth;
  #ifdef SECOND
    uniform int pairedCount;
  #endif
  attribute vec4 seat;
  attribute vec4 traits;
  attribute vec4 stick;
  attribute vec2 action;
  #ifdef ARM
    // Offsets to the nearest neighbours in each seat's own frame: right and
    // left in the same row, then right and left in the rows ahead and behind.
    attribute vec4 beside;
    attribute vec4 ahead;
    attribute vec4 behind;
  #endif
  varying vec3 lightTint;

  #ifdef BLOOM
    #ifdef AUDIENCE_LIGHT
      uniform float clapAge;
      varying vec2 lightUV;
      varying vec3 motif;
    #endif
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
    varying float palmLight;
  #endif

  mat2 rot(float a) {
    return mat2(cos(a),sin(a),-sin(a),cos(a));
  }

  #ifdef ARM
    // The turn in the vertical plane through the normal that brings a joint
    // back inside the limit. It begins gently just before the joint arrives.
    float clearance(vec3 normal, float limit, vec3 joint) {
      float a = dot(normal, joint);
      float excess = a - limit;
      if (excess <= -.03) return 0.;
      float give = excess >= .03 ? excess : (excess+.03)*(excess+.03)/.12;
      return acos(clamp((a-give)/max(.0001,length(vec2(a,joint.y))),-1.,1.)) - atan(joint.y,a);
    }

    // Keep the elbow clear of neighbouring heads. The forearm and light
    // sweep above them, so they need not fit between the seat centres.
    mat3 keepLane(mat3 turn, vec2 offset, vec3 base, vec3 elbow, float weight) {
      float spacing = length(offset);
      if (spacing < .01 || weight <= 0.) return turn;
      vec3 normal = vec3(offset.x, 0., offset.y) / spacing;
      float limit = .5*spacing - .01 - .0595 - dot(normal, base);
      float angle = min(clearance(normal, limit, turn*elbow), 1.3) * weight;
      if (angle <= 0.) return turn;
      vec3 up = vec3(0.,1.,0.);
      mat3 basis = mat3(normal, up, cross(normal, up));
      float c = cos(angle), d = sin(angle);
      return basis * mat3(c,d,0., -d,c,0., 0.,0.,1.) * transpose(basis) * turn;
    }
  #endif

  void main() {
    float r = traits.x;
    float s = traits.y;
    float side = traits.z;
    #ifdef SECOND
      side = -side;
      bool holding = gl_InstanceID < pairedCount;
    #else
      const bool holding = true;
    #endif
    float age = seconds - action.x;
    float cheer = (1.-smoothstep(.25, 1.75, age)) * step(0., age);
    // The whole house claps along with a tap. A section of it, including the
    // member who clapped, strikes sparks between the palms.
    float sparkler = max(step(.54,r),step(.01,cheer)*(1.-step(.5,abs(action.y-2.))));
    float palms = max(applause,smoothstep(0.,1.,handClap.x));
    #ifdef AUDIENCE_LIGHT
      // Each seat keeps the same role throughout a burst. Skip unused
      // billboards before calculating the shoulder and wrist transforms.
      bool contact = sparkler>.5 && clapAge<.59 && s>.35;
      bool heart = reactions.y>0. && s>.84;
      bool starlit = starAge<2.3 && s<=.84 && r>.52 && palms<.5;
      if (!contact && !heart && !starlit) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
    #endif
    // Light travels from the stage towards the back of the room over four
    // beats. Neighbouring rows raise their arms together with individual lag.
    float delay = .43*seat.z + .18*abs(seat.x);
    float front = .5+.5*cos(beat*1.5708 - delay*1.7 + .37*r);
    float crest = front*front*front*movement;
    // All rows turn together. The back reacts a few hundredths of a
    // beat later. The four-beat light ripple is independent of the arms.
    float lag = (.022 + .003*seat.z + .018*s) * (1.-.53*follow.x);
    float phase = beat*3.14159 - lag;
    float pulse = cos(phase*2.);
    // Measure travel through the visible rows, from the viewer to the
    // first row, so the wave reaches the stage from every seat.
    float rowDepth = clamp((cameraPosition.z-seat.z)/max(5.,cameraPosition.z-${firstRowZ}),0.,1.);
    float flank = min(1.,abs(seat.x-cameraPosition.x)*.095);
    float ripple = 0.;
    float blush = 0.;
    if (reactions.x<1.24) {
      float t = reactions.x - (.59*rowDepth+.14*flank+.025*r);
      ripple = smoothstep(0.,.19,t)*(1.-smoothstep(.22,.48,t));
    }
    if (reactions.y>0.) {
      // Two soft pulses expand from the centre aisle to the wings.
      float t = (1.-reactions.y)*1.6 - (.27*rowDepth+.37*flank+.065*r);
      blush = .85*smoothstep(0.,.13,t)*(1.-smoothstep(.13,.44,t))
            + smoothstep(.29,.48,t)*(1.-smoothstep(.48,.87,t));
    }
    float lift = (.225*ripple + .035*blush + .061*reactions.z)*(1.-.26*calm);
    float bounce = movement * (-.012*pulse + (.026+.025*energy)*crest + .05*follow.y + .055*cheer + lift);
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
    // Lower the surrounding lights during the star wave but respect a
    // fan's own colour and any palette selected for the whole show.
    if(stick.w<=1. && starAge<2.1) {
      float night=smoothstep(0.,.19,starAge)*(1.-smoothstep(1.14,2.1,starAge));
      tint=mix(tint,vec3(.28,.15,.78),.62*night);
    }
    if(stick.w<=1.) tint=mix(tint,vec3(1.,.105,.39),.87*blush);
    if(stick.w<=1.) tint=mix(tint,vec3(.14,.77,1.),.82*ripple);
    // Members send their actual colour, even when their playback differs.
    if(stick.w<=1.) {
      float row = floor((seat.z - ${firstRowZ}) / ${rowPitch} + .5);
      tint = waveTint(tint, mix(vec3(.20,.55,1.),vec3(.68,.35,1.),s), row / ${rowCount - 1}.);
    }
    const float folded = .8;
    float lamp = 1.-smoothstep(0.,folded,palms);
    lightTint = tint * (stick.w*brightness + .41*cheer)*lamp;

    #ifdef ARM
      // Solve the centre pose first. Seat yaw and screen clearance must
      // not steer the wrist back the other way halfway through a beat.
      float spanAngle = (.36+.055*s)*(1.-.22*calm)*(1.-.7*ripple);
      float accent = cheer * movement * sin(beat*6.283 + action.y*1.57);
      float raised = (1.-cheer*movement*.78) * (.51 + .52*pow(r,4.) - .14*hit - lift*1.6);
      // Shoulder, elbow and wrist angles in front and side elevation.
      vec3 swing = vec3(-.17 - s*.16, .14 - .07*s, .03 + accent*.32);
      vec3 tilt = vec3(raised*.83-.21, -raised*.96, -.20 - raised*.45);
      float len = .46 + .136*s + .095*step(1.01,stick.w);
      vec3 base = vec3(.2,-.441,.0);
      // Fans on the wings can reach higher. Project each shoulder through
      // the viewer's eye to find the actual corner of the broadcast.
      vec3 pivot = base;
      pivot.x *= side;
      pivot.xz = yaw * pivot.xz;
      // Measure from the resting seat, independent of the body's sway.
      pivot = vec3(seat.x,origin.yz) + modelMatrix[3].xyz + seat.w * pivot;
      float depth = 1. - pivot.z / cameraPosition.z;
      float line = pivot.x - cameraPosition.x * pivot.z / cameraPosition.z;
      float edge = abs(line) - screenHalfWidth * depth;
      float close = subjective*(1.-smoothstep(1.3,4.,cameraPosition.z-origin.z));
      // Keep sticks more upright where the crowd faces across the stage.
      float sideOn = smoothstep(.18,.9,abs(traits.w));
      float bias = .22*side*(1.-sideOn)*clamp(line/max(1.,cameraPosition.z-pivot.z),-1.,1.);
      if (subjective > .5) {
        float wing = smoothstep(-.28,.86,edge-.46*close);
        float reach = mix(.33,.10,wing) + close*.14 - .073*hit;
        // Bring nearby grips over their own seats so neighbours don't
        // stack both lights in the same gap when they swing together.
        swing.y += close*(.32+.12*s);
        len = mix(.405,.485,smoothstep(-.28,.86,edge)) + s*.079;
        tilt = vec3(-.18 - reach*1.65 - .35*raised, -.14 - .47*raised-.24*reach, -.13 - .31*raised);
        swing.z = .025+accent*.24;
        #ifndef SECOND
          // At a near corner, keep the grip steady and let the wrist
          // trace the arc through the open space under the screen.
          float corner = close*smoothstep(.01,.18,edge)*(1.-smoothstep(.32,.65,edge));
          swing.y -= corner*.21*side*sign(line);
          bias = mix(bias,.28*side*sign(line),corner);
        #endif
      }
      #ifdef SECOND
        if (holding) {
          // Tuck the other elbow down. The second light sweeps in the
          // same direction at head height, below the raised lights.
          swing.xy = vec2(.09, -.10*s);
          float nearLift = 1.-smoothstep(.8,2.6,cameraPosition.z-seat.z);
          tilt = vec3(-2.50 + .52*r + .58*nearLift + .18*lift, -.09, -.18);
        } else {
          // The free hand waits in front of the collar, turned towards the chin.
          swing = vec3(-.04,.25,0.);
          tilt = vec3(-2.97,-.36,-.22);
          lamp = 0.;
          lightTint = vec3(0.);
        }
      #endif
      // Fan out from the viewer at the crest, then rejoin the current beat.
      float fan = side*ripple*(1.-.25*calm)*clamp((seat.x-cameraPosition.x)*.55,-1.,1.);
      if (holding) {
        tilt.z *= 1.-.78*sideOn;
        swing.yz -= vec2(.16*fan,.33*fan + bias);
      }
      float gap = 0.;
      if (palms > 0.) {
        // A shared tempo for each pair of hands, with a brief pause on
        // contact. Leave just enough room on each side for the open palms.
        gap = 1.-smoothstep(.09*s,.87+.09*s,handClap.y);
        if (applause>0.) gap = mix(gap,max(0.,1.09*abs(sin(seconds*(7.8+2.6*s)+r*6.283))-.09),applause);
        float reach = .0395 + (.13+.05*r)*gap;
        float clapLean = -.58-.31*r-.065*gap;
        // Both palms meet between the shoulders, so a close neighbour narrows
        // both elbows and the open hands together. The whole row claps in the
        // same pose, so neighbouring elbows lean forward side by side.
        float elbowX = base.x;
        float elbowZ = .4*sin(clapLean);
        for (int i = 0; i < 2; i++) {
          vec2 d = i == 0 ? beside.xy : beside.zw;
          float spacing = length(d);
          if (spacing < .01) continue;
          float across = max(.3, abs(d.x)/spacing);
          float forward = .5*d.y/spacing;
          float room = .5*spacing - .01;
          elbowX = min(elbowX, (room - .0595 - forward*elbowZ)/across);
          reach = min(reach, max(.0395, (room - .0468 - forward*(elbowZ-.05))/across - .03));
        }
        float together = palms;
        #ifdef SECOND
          // The free hand rises past the shoulder within a row of tightly
          // packed seats: narrow it first, then draw the elbow in and the
          // forearm back as it passes, between the two heads in front.
          if (!holding) together = smoothstep(0.,.4,palms);
        #endif
        swing = mix(swing,vec3(asin(clamp((base.x-elbowX)/.4,-1.,1.)),
                               asin(clamp((elbowX-reach)/.4,-1.,1.)),.052-.19*gap),together);
        tilt = mix(tilt,vec3(clapLean,-.10,-.14-.11*s),palms);
        #ifdef SECOND
          float rise = holding ? 0. : 4.*palms*(1.-palms);
          swing.xy += vec2(.4,-.4)*rise;
          tilt.y += .6*rise;
        #endif
      }
      mat2 shoulder = rot(swing.x), elbow = rot(swing.y), wrist = rot(swing.z);
      mat2 bend = rot(tilt.x), fore = rot(tilt.y), pitch = rot(tilt.z);
      vec3 upper = vec3(0.,.4,0.);
      upper.xy = shoulder * upper.xy;
      upper.yz = bend * upper.yz;
      // Correct the upper arm first. The elbow carries the wrist along,
      // without rotating the stick away from the shared beat.
      mat3 lane = mat3(1.);
      #ifndef SECOND
      vec2 armFrame = vec2(side, 1.);
      vec4 besideArm = side > 0. ? beside : beside.zwxy;
      vec4 aheadArm = side > 0. ? ahead : ahead.zwxy;
      vec4 behindArm = side > 0. ? behind : behind.zwxy;
      lane = keepLane(lane, aheadArm.xy*armFrame, base, upper, 1.-palms);
      lane = keepLane(lane, aheadArm.zw*armFrame, base, upper, 1.-palms);
      lane = keepLane(lane, behindArm.xy*armFrame, base, upper, 1.-palms);
      lane = keepLane(lane, behindArm.zw*armFrame, base, upper, 1.-palms);
      lane = keepLane(lane, besideArm.xy*armFrame, base, upper, 1.-palms);
      lane = keepLane(lane, besideArm.zw*armFrame, base, upper, 1.-palms);
      upper = lane * upper;
      #endif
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
        palmLight = palms*(1.+.58*(1.-gap)*(1.-applause));
        if (position.y < .4) {
          p.xy = shoulder*p.xy;
          p.yz = bend*p.yz;
          n.xy = shoulder*n.xy;
          n.yz = bend*n.yz;
          p = base + lane*p;
          n = lane*n;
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
            p = mix(vec3(0.,.09,0.),p,palms);
            p.x += (.14*gap)*p.z;
          } else if (palms>0.) {
            // The thumb opens out behind the palm as the fingers unfold.
            if (part>1.1) p += vec3(.022,.016,.063)*palms;
            float thickness = 1.-.385*palms;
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
      mat3 turn = mat3(1.);
      if (holding && palms < 1. && depth > 0. && edge < 1.85) {
        // Near the eye, pushing a tip sideways can reverse its projected
        // swing. Pass below the corner and turn out only on the wings.
        float k = mix(smoothstep(-.34,.51,edge),.56*smoothstep(.32,1.34,edge),close);
        float corner = sign(line) * screenHalfWidth;
        vec3 inward = vec3(-sign(line)*k, 1.-k, 0.);
        inward.z = (inward.x*(corner-cameraPosition.x) - inward.y*cameraPosition.y) / cameraPosition.z;
        inward = normalize(inward);
        float room = dot(inward,vec3(corner,0.,0.)-pivot)/seat.w;
        // Leave space for the sides of the arc even at its centre.
        vec3 reach = lower + v*(.1+(.1+len)*lamp);
        vec2 limit = abs(inward.xy);
        float clearance = .052 + .045*r + .036*max(0.,raised) + .46*limit.x;
        inward.xz = rot(-traits.w) * inward.xz;
        inward.x *= side;
        vec3 tip = upper + reach;
        float height = dot(inward,tip);
        float over = height + clearance - room;
        if (room > .0 && over > -.12) {
          vec3 tangent = tip - inward*height;
          float span = max(.0001,length(tangent));
          tangent /= span;
          // Ease into the turn, with no stop or stretch at the apex.
          float offset = over >= .12 ? over : (over+.12)*(over+.12)/.48;
          // Keep the tip clear until it has folded away, then ease into the clap.
          float target = height - offset*(1.-smoothstep(folded,1.,palms));
          float radius2 = dot(tip,tip);
          float extension = sqrt(max(0.,radius2-target*target));
          float c = (height*target+span*extension)/radius2;
          float d = (height*extension-span*target)/radius2;
          mat3 basis = mat3(inward,tangent,cross(inward,tangent));
          turn = basis * mat3(c,d,0., -d,c,0., 0.,0.,1.) * transpose(basis);
        }
        // A tilted forearm can rise on its way to vertical. Bound the
        // whole arc once so neither turnaround can enter the screen.
        vec3 arm = turn*reach;
        arm.xz = yaw * vec2(side*arm.x,arm.z);
        float travel = dot(limit,vec2(length(arm.xy),abs(arm.x)));
        float freeSpace = room - dot(inward,turn*tip) - .04 - .055*limit.x;
        spanAngle = min(spanAngle,max(0.,freeSpace)/max(.001,travel));
      }
      p = base + turn*(p-base);
      v = turn*v;
      n = turn*n;
      #ifdef AUDIENCE_LIGHT
        // Centre the spark between the palms before the seat turns to face the stage.
        if (contact) p.x = 0.;
      #endif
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
          // Long hair falls behind the shoulders, not out over a neighbour.
          float flare = fullness*lengthMask;
          float k = 1. + curl*5. + .07*s;
          p.xz *= vec2(k + .2*flare, k + .3*flare);
          p.z += .05*flare;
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
    #ifdef ARM
      // Sweep both hands parallel to the stage, about the corrected elbow.
      // The grip, tube and halo turn together even on the angled wings.
      #ifndef BLOOM
      if (position.y >= .4)
      #endif
      {
        vec3 joint = base + turn*upper;
        joint.xz = yaw * vec2(side*joint.x,joint.z);
        mat2 sweep = rot(spanAngle*cos(phase)*(1.-palms)*movement);
        p.xy = joint.xy + sweep*(p.xy-joint.xy);
        v.xy = sweep*v.xy;
        n.xy = sweep*n.xy;
      }
    #endif
    p = origin + p*seat.w;

    #ifdef AUDIENCE_LIGHT
      // Use the same transformed wrist as the solid arm. Lights live in
      // the seating geometry and can be occluded by nearer spectators.
      float distanceZ = max(.1,cameraPosition.z-p.z-modelMatrix[3].z);
      float size;
      if (contact) {
        float t = (clapAge-.14-.045*s)/.40;
        motif = vec3(t,1.,r);
        size = .255;
        p.y += .10;
      } else if (heart) {
        float t = ((1.-reactions.y)*1.6 - (.24*rowDepth+.21*flank+.30*r))/.84;
        motif = vec3(t,0.,r);
        size = (.145+.084*r)*smoothstep(0.,.21,t)*(1.+.085*sin(17.*t));
        // Soft pink light rises out of each little group of fans.
        p = mix(origin,p,.43);
        p.y += .04 + .48*t;
        p.x += side*.13*sin(t*3.14);
      } else {
        float t = (starAge-(.82*rowDepth+.48*s+.21*flank))/.81;
        motif = vec3(t,2.,r);
        size = (.16+.13*s)*(.45+.55*sin(3.14159*clamp(t,0.,1.)));
        p = mix(origin,p,.69+.28*s);
        p.y += .24*t;
        p.x += side*.065;
      }
      if (motif.x<=0. || motif.x>=1.) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
      lightUV = position.xy;
      p.xy += lightUV * min(size,distanceZ*.042);
      p.z += .19;
    #elif defined(BLOOM)
      vec3 eye = normalize(cameraPosition-p-modelMatrix[3].xyz);
      vec3 lateral = cross(v,eye);
      float sine = length(lateral);
      vec3 across = lateral / max(sine,.0001);
      // A fixed step towards the eye sinks into a tilted tube, slicing
      // the glow into bright strips. Offset along the cylinder normal.
      vec3 outward = cross(across,v);
      p += seat.w*lamp*(glow.x*across + glow.y*v + outward*(${tubeRadius}+.003));
      // A star travels from the nearest rows towards the stage. Use the
      // same tip, direction and depth test as the real moving penlight.
      float local = starAge - (.9*rowDepth+.41*r+.26*flank);
      sparkle = smoothstep(0.,.13,local)*(1.-smoothstep(.18,.76,local))
              * smoothstep(.36,.69,s)*(1.-.23*calm);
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
  uniform vec2 handClap;
  uniform float houseLights;
  uniform vec3 glare;
  varying float palmLight;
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
          vec3 warm = vec3(.26,.14,.12) + vec3(.84,.32,.065)*handClap.x;
          color += (wash + warm) * palmLight * smoothstep(.39,.87,localPoint.y)
                   * (.098 + .26*rim + .13*beam);
        #endif
      } else if (surface<2.5) {
        float a = atan(localPoint.x,localPoint.z);
        // Fade the strands once they are finer than a pixel, so distant heads
        // stay calm instead of shimmering as they move.
        float phase = a*69.+60.*localPoint.y+7.*seed;
        float strands = sin(phase)*(1.-smoothstep(.9,2.4,fwidth(phase)));
        spec = .85 + .14*strands;
        color += vec3(.057,.068,.131)*pow(beam,3.)*spec;
      } else {
        color += vec3(.055,.039,.092);
      }
      color += wash*(.04*beam + .28*key + .13*rim)*spec;
      color += lightTint*(.072*rim + .068*beam);
      color += mix(wash,lightTint,.45)*(.22*key + .25*rim + .13*beam)*reflected*spec;
      // Warm house lights from above between songs, and the blinders and
      // jets on the stage edging every head and shoulder towards it.
      color += vec3(.3,.25,.2)*houseLights*(.18 + .6*beam + .3*rim)*spec;
      color += glare*(.34*rim + .1*key + .06*beam)*spec;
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
      // Turn the four diffraction rays slightly off the tube axis.
      vec2 rays=abs(mat2(.94,.342,-.342,.94)*(glow-vec2(0.,halfLength-.014)));
      // Cap the bloom on sticks only an arm's length from the camera.
      rays*=1.+1.1*smoothstep(.16,.55,gl_FragCoord.w);
      float radius=length(rays);
      float star=exp(-rays.x*rays.y*425.-radius*4.)*(1.-smoothstep(.20,.29,radius));
      tint+=(vec3(1.36,1.28,1.62)*star + lightTint*.52*exp(-radius*12.))*sparkle;
    }
    gl_FragColor = sRGBTransferEOTF(vec4(tint,min(1.,halo+core)));
    #include <colorspace_fragment>
  }
`

// Project reactions at the fans' hands, independent of the controls.
const audienceLights = /* glsl */ `
  varying vec2 lightUV;
  varying vec3 motif;
  void main() {
    float t=motif.x;
    vec2 q=lightUV;
    float fade=1.-smoothstep(.59,1.,t);
    vec3 rgb;
    float alpha;
    if(motif.y>1.5) {
      // A four-point glint catches the light as the wrist turns.
      float a=.44*(t+motif.z-1.);
      vec2 ray=abs(mat2(cos(a),sin(a),-sin(a),cos(a))*q);
      float radius=length(ray);
      float light=exp(-ray.x*ray.y*36.-radius*1.5)*(1.-smoothstep(.54,.98,radius));
      rgb=mix(vec3(1.,.62,.26),vec3(1.,1.,.99),smoothstep(.04,.39,light));
      alpha=(light*1.8+.32*exp(-radius*radius*4.))*smoothstep(0.,.24,t)*(1.-smoothstep(.31,1.,t));
    } else if(motif.y>.5) {
      // Small rays fan out and fall away above the point of contact.
      q.y += .18 + t*t*.44;
      float radius=length(q);
      float angle=atan(q.x,q.y);
      float spoke=cos(12.*angle+motif.z*3.);
      float ring=radius-.11-.85*t;
      float rays=smoothstep(.66,.97,spoke)*exp(-ring*ring*87.)
                *(1.-smoothstep(1.21,1.74,abs(angle)));
      float flash=exp(-radius*radius*6.-4.*t);
      rgb=mix(vec3(1.,.51,.13),vec3(1.,.98,.73),rays+flash);
      alpha=(rays+flash)*fade;
    } else {
      q.y+=.16-.58*sqrt(abs(q.x));
      float d=length(q)-.54;
      float w=max(fwidth(d),.048);
      float rim=1.-smoothstep(.02,.065+w,abs(d));
      rgb=mix(vec3(1.,.12,.44),vec3(1.,.93,.98),rim);
      alpha=(.56*(1.-smoothstep(-w,w,d))+.8*rim+.52*exp(-abs(d)*8.))*fade*smoothstep(0.,.16,t);
    }
    gl_FragColor=sRGBTransferEOTF(vec4(rgb,clamp(alpha,0.,1.)));
    #include <colorspace_fragment>
  }
`

export type Spectator = {
  row: number
  x: number
  y: number
  z: number
  scale: number
  r: number
  s: number
  // The hand that holds the light stick: 1 on the spectator's right.
  side: number
  yaw: number
  hue: number
  brightness: number
  // Offsets to the neighbours in this spectator's own turned and scaled
  // frame: right and left in the row, then right and left ahead and behind.
  lanes: number[]
}

// Seats and builds for the whole house, in a fixed order. Two arms raised into
// the same narrow gap would cross, so one of the pair takes the other hand.
export function audienceLayout() {
  let state = 574829
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296
  const rows: Spectator[][] = []
  for (let row = 0; row < rowCount; row++) {
    const line: Spectator[] = []
    rows.push(line)
    for (let col = -36; col <= 36; col++) {
      const x = (col + 0.5 * (row % 2)) * 0.606 + (rand() - 0.5) * 0.159
      const stature = (rand() - 0.5) * 0.092
      // Fit more staggered rows into the same floor and keep its slope.
      // Even with jitter the next row must clear the viewer's 42 cm cutoff.
      const depth = row * rowPitch
      const z = firstRowZ + depth + (rand() - 0.5) * 0.105
      const y = -1.455 + stature + depth / 28
      const scale = 0.936 + 0.123 * rand()
      const r = rand()
      const s = rand()
      const side = rand() > 0.62 ? -1 : 1
      const yaw = -Math.atan2(x, z) * 0.84 + (rand() - 0.5) * 0.33
      const hue = rand()
      const brightness = 0.69 + rand() * 0.31
      line.push({ row, x, y, z, scale, r, s, side, yaw, hue, brightness, lanes: [] })
    }
  }
  for (const line of rows) {
    for (let i = 0; i + 1 < line.length; i++) {
      const [left, right] = [line[i], line[i + 1]]
      if (left.side < 0 || right.side > 0 || right.x - left.x >= 0.55) continue
      // Prefer a move that opens no new crossing, then the wider gap.
      const before = line[i - 1]
      const after = line[i + 2]
      const crowdedBefore = !!before && before.side > 0
      const crowdedAfter = !!after && after.side < 0
      const roomBefore = before ? left.x - before.x : 9
      const roomAfter = after ? after.x - right.x : 9
      if (crowdedBefore === crowdedAfter ? roomBefore > roomAfter : !crowdedBefore) left.side = -1
      else right.side = 1
    }
  }
  const offset = (from: Spectator, to?: Spectator) => {
    if (!to) return [0, 0]
    const [dx, dz] = [to.x - from.x, to.z - from.z]
    const [c, s] = [Math.cos(from.yaw), Math.sin(from.yaw)]
    return [(c * dx + s * dz) / from.scale, (c * dz - s * dx) / from.scale]
  }
  for (const line of rows) {
    for (const [i, seat] of line.entries()) {
      const near = (other: Spectator) => Math.abs(other.x - seat.x) < 0.7
      const toRight = (other: Spectator) => other.x >= seat.x
      const toLeft = (other: Spectator) => other.x < seat.x
      const ahead = rows[seat.row - 1]?.filter(near) ?? []
      const behind = rows[seat.row + 1]?.filter(near) ?? []
      seat.lanes = [
        line[i + 1],
        line[i - 1],
        ahead.find(toRight),
        ahead.filter(toLeft).pop(),
        behind.find(toRight),
        behind.filter(toLeft).pop(),
      ].flatMap((other) => offset(seat, other))
    }
  }
  return rows.flat()
}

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
    handClap: { value: new THREE.Vector2() },
    clapAge: { value: 1 },
    sticks: { value: new THREE.Vector4(0, 0, 0, 0) },
    previousSticks: { value: new THREE.Vector4(0, 0, 0, 0) },
    waveProgress: { value: 1 },
    subjective: { value: 0 },
    energy: { value: 0 },
    level: { value: 1 },
    calm: { value: 1 },
    starAge: { value: 5 },
    sideSeating: { value: 0 },
    screenHalfWidth: { value: 8 },
    pairedCount: { value: 0 },
    houseLights: { value: 0 },
    glare: { value: new THREE.Vector3() },
  }
  const layout = audienceLayout()
  const lights: number[] = []
  const heads: THREE.Vector3[] = []
  const seats: number[] = []
  for (const { x, y, z, hue, brightness } of layout) {
    if (Math.abs(x) < 5.3 && z >= 10 && z < 21.4) seats.push(heads.length)
    heads.push(new THREE.Vector3(x, y, z))
    const tint = new THREE.Color(houseColor(hue)).convertLinearToSRGB()
    lights.push(tint.r, tint.g, tint.b, brightness)
  }
  // Keep player seats near the stage and inside the audience camera's field of view.
  seats.sort((a, b) => {
    const score = (v: THREE.Vector3) => Math.abs(v.x) * 1.25 + Math.abs(v.z - 15.1)
    return score(heads[a]) - score(heads[b])
  })
  seats.length = 240
  // Share one compact buffer across the body, arm, and glow passes. Only
  // rebuild it after the camera moves or the room changes, never per beat.
  const records = layout.map(
    (seat, i) =>
      new Float32Array([
        seat.x,
        seat.y,
        seat.z,
        seat.scale,
        seat.r,
        seat.s,
        seat.side,
        seat.yaw,
        ...lights.slice(i * 4, i * 4 + 4),
        -100,
        0,
        ...seat.lanes,
      ]),
  )
  const stride = 26
  const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(heads.length * stride), stride)
  buffer.setUsage(THREE.DynamicDrawUsage)
  const attributes = {
    seat: new THREE.InterleavedBufferAttribute(buffer, 4, 0),
    traits: new THREE.InterleavedBufferAttribute(buffer, 4, 4),
    stick: new THREE.InterleavedBufferAttribute(buffer, 4, 8),
    action: new THREE.InterleavedBufferAttribute(buffer, 2, 12),
    beside: new THREE.InterleavedBufferAttribute(buffer, 4, 14),
    ahead: new THREE.InterleavedBufferAttribute(buffer, 4, 18),
    behind: new THREE.InterleavedBufferAttribute(buffer, 4, 22),
  }
  const passes: THREE.InstancedBufferGeometry[] = []

  function batch(source: THREE.BufferGeometry, pass: 'body' | 'arm' | 'halo' | 'lights', second = false) {
    const arm = pass !== 'body'
    const halo = pass === 'halo'
    const lights = pass === 'lights'
    const geo = new THREE.InstancedBufferGeometry()
    passes.push(geo)
    geo.index = source.index
    geo.attributes = { ...source.attributes, ...attributes }
    geo.instanceCount = heads.length
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: pose,
      fragmentShader: lights ? audienceLights : halo ? bloom : shade,
      defines: {
        ...(arm && { ARM: 1 }),
        ...((halo || lights) && { BLOOM: 1 }),
        ...(lights && { AUDIENCE_LIGHT: 1 }),
        ...(second && { SECOND: 1 }),
      },
      side: arm ? THREE.DoubleSide : THREE.FrontSide,
      transparent: halo || lights,
      depthWrite: !(halo || lights),
      forceSinglePass: halo || lights,
      ...(halo && {
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.frustumCulled = false
    root.add(mesh)
    return mesh
  }
  const body = silhouette(false)
  const people = batch(body.geo, 'body')
  const arm = silhouette(true)
  const firstArm = batch(arm.geo, 'arm')
  const secondArm = batch(arm.geo, 'arm', true)
  const plane = new THREE.PlaneGeometry(2, 2)
  const glow = batch(plane, 'halo')
  const secondGlow = batch(plane, 'halo', true)
  const flashes = batch(new THREE.PlaneGeometry(2, 2), 'lights')
  flashes.name = 'audience-lights'
  flashes.renderOrder = 1

  const frustum = new THREE.Frustum()
  const projection = new THREE.Matrix4()
  const projected = new THREE.Vector3()
  const viewerSeats = new Set(seats)
  const previous = new THREE.Frustum()
  const singles = new Uint32Array(heads.length)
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
    let singleCount = 0
    for (let i = 0; i < heads.length; i++) {
      if (hiddenSeat === i) continue
      if (hiddenSeat >= 0 && heads[i].z > heads[hiddenSeat].z - 0.42) continue
      // Include the sweep of the arm and the glow beyond the tip.
      if (camera && frustum.planes.some((plane) => plane.distanceToPoint(heads[i]) < -radius)) continue
      // Pack nearby two-stick fans first so their second arm and halo
      // reuse the same buffer. A real guest always keeps one stick.
      if (camera && camera.position.z - heads[i].z < 8 && layout[i].r < 0.9 && records[i][11] <= 1)
        buffer.array.set(records[i], count++ * stride)
      else singles[singleCount++] = i
    }
    uniforms.pairedCount.value = count
    for (let i = 0; i < singleCount; i++) buffer.array.set(records[singles[i]], count++ * stride)
    for (const geo of passes) geo.instanceCount = count
    secondGlow.geometry.instanceCount = uniforms.pairedCount.value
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
    setCompact(enabled: boolean) {
      body.setCompact(enabled)
      arm.setCompact(enabled)
      people.geometry.setDrawRange(0, body.total)
    },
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
      uniforms.previousSticks.value.copy(lights.previousSticks)
      uniforms.waveProgress.value = lights.waveProgress.value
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
      uniforms.handClap.value.copy(lights.handClap)
      uniforms.clapAge.value = Math.min(1, lights.clapAge)
      uniforms.houseLights.value = lights.house
      uniforms.glare.value.copy(lights.glare)
      flashes.visible = !reduced && (lights.reactions.y > 0 || lights.clapAge < 0.59 || lights.burstAge < 2.3)
      updateVisible(camera)
      const clapping = uniforms.applause.value > 0 || uniforms.handClap.value.x > 0
      secondArm.geometry.instanceCount = clapping ? firstArm.geometry.instanceCount : uniforms.pairedCount.value
      firstArm.geometry.setDrawRange(0, clapping ? arm.total : arm.geo.drawRange.count)
      secondArm.geometry.setDrawRange(0, firstArm.geometry.drawRange.count)
      glow.visible = secondGlow.visible = uniforms.applause.value < 0.8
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
