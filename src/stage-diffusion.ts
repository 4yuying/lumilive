import * as T from 'three'

// Diffuse the venue itself, before the browser composites the separate
// YouTube frame. This also works when WebKit skips backdrop-filter on WebGL.
export class StageDiffusion {
  private texture?: T.FramebufferTexture
  private origin = new T.Vector2()
  private viewport = new T.Vector2()
  private bounds = new T.Vector4()
  private crop = new T.Vector4()
  private camera = new T.Camera()
  private material = new T.ShaderMaterial({
    uniforms: {
      venue: { value: null },
      viewport: { value: this.viewport },
      bounds: { value: this.bounds },
      crop: { value: this.crop },
      portrait: { value: false },
      terraces: { value: false },
    },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    vertexShader: /* glsl */ `
      uniform vec2 viewport;
      uniform vec4 crop;
      void main() {
        vec2 pixel = crop.xy + uv * crop.zw;
        gl_Position = vec4(pixel / viewport * 2. - 1., 0., 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D venue;
      uniform vec4 bounds; // centre x, bottom y, half-width, height in drawing-buffer pixels
      uniform vec4 crop;
      uniform bool portrait;
      uniform bool terraces;
      void main() {
        vec2 p = gl_FragCoord.xy - bounds.xy;
        float x = abs(p.x) - bounds.z;
        float h = bounds.w;
        // A rounded transition from the wings to the stage lip. Shoulders
        // need more diffusion than the upper rig and the speaker cabinets.
        if (x < 0. && p.y > 0.) discard;
        float shoulder = 1. - smoothstep(0., .35, abs(p.y / h - .16));
        vec2 reach = vec2(portrait ? .049 + .095 * shoulder : .082, portrait ? .075 : .048) * h;
        float distanceToEdge = length(max(vec2(x, -p.y), 0.) / reach);
        float strength = 1. - smoothstep(0., 1., distanceToEdge);
        if (p.y > 0.) strength *= portrait ? 1. - smoothstep(.93, 1.04, p.y / h) : 0.;
        if (strength < .005) discard;

        // A fixed spiral of bilinear taps avoids a moving noise pattern.
        vec2 uv = (gl_FragCoord.xy - crop.xy) / crop.zw;
        vec2 radius = min(35., h * .054) * (.45 + .55 * strength) / crop.zw;
        // Keep the horizontal LED strips distinct below the screen.
        radius.y *= mix(.32, 1., smoothstep(0., .06 * h, p.y));
        // Keep individual lights legible where the audience crosses the seam.
        if (terraces) radius *= mix(.92, .31, smoothstep(.41, .56, abs(p.x) / bounds.z));
        vec2 direction = vec2(1., 0.);
        vec3 light = vec3(0.);
        for (int i = 0; i < 32; ++i) {
          float r = (float(i) + .5) / 32.;
          vec2 tap = uv + direction * radius * r;
          if (p.y < 0. && x < 0.) tap.y = min(tap.y, (bounds.y - crop.y - .5) / crop.w);
          light += texture2D(venue, tap).rgb;
          direction = mat2(-.737369, .675490, -.675490, -.737369) * direction;
        }
        gl_FragColor = vec4(light / 32., strength);
      }
    `,
  })
  private quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.material)

  constructor() {
    this.quad.frustumCulled = false
  }

  draw(
    renderer: T.WebGLRenderer,
    left: number,
    bottom: number,
    width: number,
    height: number,
    portrait: boolean,
    terraces: boolean,
  ) {
    const { x: w, y: h } = renderer.getDrawingBufferSize(this.viewport)
    const scale = renderer.getPixelRatio()
    const centre = (left + width / 2) * scale
    const foot = h - bottom * scale
    const size = height * scale
    if (!w || !h || (!portrait && foot <= 0)) return
    this.bounds.set(centre, foot, width * scale / 2, size)
    // Round up the copy area in blocks to reuse the texture during zooms.
    // Landscape shows only need a narrow section of the floor.
    const cropW = Math.min(w, Math.ceil((width * scale + size * .4) / 128) * 128)
    const cropH = Math.min(h, Math.ceil((size * (portrait ? 1.26 : .24)) / 64) * 64)
    const x = T.MathUtils.clamp(Math.round(centre - cropW / 2), 0, w - cropW)
    const y = T.MathUtils.clamp(Math.floor(foot - size * .15), 0, h - cropH)
    if (!this.texture || this.crop.z !== cropW || this.crop.w !== cropH) {
      this.texture?.dispose()
      this.texture = new T.FramebufferTexture(cropW, cropH)
      this.texture.minFilter = this.texture.magFilter = T.LinearFilter
      this.material.uniforms.venue.value = this.texture
    }
    this.crop.set(x, y, cropW, cropH)
    this.material.uniforms.portrait.value = portrait
    this.material.uniforms.terraces.value = terraces
    renderer.copyFramebufferToTexture(this.texture, this.origin.set(x, y))
    const clear = renderer.autoClear
    renderer.autoClear = false
    try {
      renderer.render(this.quad, this.camera)
    } finally {
      renderer.autoClear = clear
    }
  }

  dispose() {
    this.texture?.dispose()
    this.quad.geometry.dispose()
    this.material.dispose()
  }
}
