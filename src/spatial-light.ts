import { Matrix3, type Vector4 } from 'three'

export function lampGrade({ x, y, z }: Vector4) {
  // Re-light the blue-violet lamps from their luminance so red and green
  // scenes still have a bright source. Keep a little of each original hue.
  return new Matrix3().set(
    0.09 + 0.16 * x,
    0.26 * x,
    0.58 * x,
    0.16 * y,
    0.09 + 0.26 * y,
    0.58 * y,
    0.16 * z,
    0.26 * z,
    0.09 + 0.58 * z,
  )
}

// p uses stage metres: zero at the centre line, the deck at y≈1 and the
// overhead truss at y≈9. Lamps use their emitter position, not the beam tip.
// Preserve the exact original colour pipeline without a four-zone wash.
export const spatialLight = /* glsl */ `
  uniform vec4 zones[4];
  vec3 rigLight(vec3 original, vec3 fallback, vec2 p) {
    if (zones[0].w < .5) return fallback;
    vec3 tint=mix(zones[0].rgb,zones[1].rgb,smoothstep(-2.35,2.35,p.x));
    tint=mix(tint,zones[2].rgb,smoothstep(6.7,8.9,p.y));
    tint=mix(tint,zones[3].rgb,1.-smoothstep(1.45,3.75,p.y));
    vec3 local=.09*original+tint*dot(original,vec3(.16,.26,.58));
    return mix(fallback,local,.9);
  }
`
