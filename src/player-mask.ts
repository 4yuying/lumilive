// The player is a DOM element above the canvas, so whatever the canvas draws
// where the video is gets cut off at the edge of the video, and looks as if
// it were behind the screen. Effects in front of the stage fade out before
// they reach it. The video covers the wall at z = 0, from -width to width
// and from the deck at y = 0 up to the top.
export const playerMask = /* glsl */ `
  uniform vec2 playerWall;
  // Metres between the line of sight to p and the edge of the video, measured
  // on the wall. Negative where the video covers p.
  float clearOfPlayer(vec3 p) {
    float depth = cameraPosition.z - p.z;
    if (depth <= .001) return 99.;
    vec2 hit = cameraPosition.xy + (p.xy - cameraPosition.xy) * cameraPosition.z / depth;
    vec2 d = abs(vec2(hit.x, hit.y - .5 * playerWall.y)) - .5 * vec2(2. * playerWall.x, playerWall.y);
    return length(max(d, 0.)) + min(max(d.x, d.y), 0.);
  }
`
