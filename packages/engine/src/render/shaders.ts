/** GLSL for the renderer. Every pass draws one full-screen triangle. */

export const FULLSCREEN_VS = /* glsl */ `#version 300 es
out vec2 vUv;
void main() {
  // Three vertices that cover the screen, no buffers needed.
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * Draws each cell: its fill, then its atlas glyph on top, tinted by the cell's
 * color. The result is premultiplied, so any background can go behind it.
 */
export const GLYPH_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uAtlas;
uniform sampler2D uCells;   // glyph lo, glyph hi, brightness, depth
uniform sampler2D uColors;  // r, g, b
uniform sampler2D uFills;   // r, g, b, cover
uniform vec2 uResolution;   // target size in px
uniform vec2 uOffset;       // grid origin in px, from the top left
uniform vec2 uCellSize;     // px
uniform ivec2 uGridSize;    // cols, rows
uniform int uAtlasColumns;
uniform vec2 uAtlasSize;    // px
uniform float uFog;         // how much far cells dim, 0..1

out vec4 outColor;

void main() {
  vec2 px = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y) - uOffset;
  vec2 cellF = px / uCellSize;
  ivec2 cell = ivec2(floor(cellF));
  if (cell.x < 0 || cell.y < 0 || cell.x >= uGridSize.x || cell.y >= uGridSize.y) {
    outColor = vec4(0.0);
    return;
  }

  vec4 fill = texelFetch(uFills, cell, 0);
  vec4 data = texelFetch(uCells, cell, 0);
  int glyph = int(data.r * 255.0 + 0.5) + int(data.g * 255.0 + 0.5) * 256;
  float coverage = 0.0;
  if (glyph != 0) {
    ivec2 slot = ivec2(glyph % uAtlasColumns, glyph / uAtlasColumns);
    vec2 atlasPx = (vec2(slot) + fract(cellF)) * uCellSize;
    coverage = texture(uAtlas, atlasPx / uAtlasSize).a;
  }

  vec3 color = texelFetch(uColors, cell, 0).rgb * data.b * (1.0 - uFog * data.a);
  float under = fill.a * (1.0 - coverage);
  outColor = vec4(fill.rgb * under + color * coverage, under + coverage);
}`;

/**
 * Places one quad per cell, for characters that have left their cells. Drawn
 * in parts: first every fill, which stays home and fades as its character
 * leaves, then the characters, and last the ones that are held.
 */
export const LOOSE_VS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D uCells;
uniform sampler2D uColors;
uniform sampler2D uFills;
uniform sampler2D uPose;    // shift across, shift down (in cell widths), turn, heat (2 more when held)
uniform vec2 uResolution;
uniform vec2 uOffset;
uniform vec2 uCellSize;
uniform ivec2 uGridSize;
uniform int uAtlasColumns;
uniform int uPart;          // 0 = fills, 1 = free characters, 2 = held ones
uniform float uFog;

out vec2 vCorner;
flat out vec2 vSlot;
flat out vec4 vColor;

void main() {
  ivec2 cell = ivec2(gl_InstanceID % uGridSize.x, gl_InstanceID / uGridSize.x);
  vec4 data = texelFetch(uCells, cell, 0);
  vec4 pose = texelFetch(uPose, cell, 0);
  int glyph = int(data.r * 255.0 + 0.5) + int(data.g * 255.0 + 0.5) * 256;

  vec2 corner = vec2(float(gl_VertexID % 2), float(gl_VertexID / 2));
  vCorner = corner;
  vSlot = vec2(float(glyph % uAtlasColumns), float(glyph / uAtlasColumns));
  vec2 px = uOffset + (vec2(cell) + corner) * uCellSize;

  if (uPart > 0) {
    bool held = pose.w > 1.5;
    float heat = held ? pose.w - 2.0 : pose.w;
    if (glyph == 0 || held != (uPart == 2)) {
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0); // nothing to see
      return;
    }
    // Moving characters light up and grow a little.
    vec2 arm = (corner - 0.5) * uCellSize * (1.0 + 0.35 * heat);
    float c = cos(pose.z);
    float s = sin(pose.z);
    px = uOffset + (vec2(cell) + 0.5) * uCellSize + pose.xy * uCellSize.x + vec2(arm.x * c - arm.y * s, arm.x * s + arm.y * c);
    vColor = vec4(texelFetch(uColors, cell, 0).rgb * data.b * (1.0 - uFog * data.a) * (1.0 + 0.7 * heat), 1.0);
  } else {
    vec4 fill = texelFetch(uFills, cell, 0);
    float here = 1.0 - smoothstep(0.2, 1.4, length(pose.xy));
    vColor = vec4(fill.rgb, 1.0) * fill.a * here;
  }
  gl_Position = vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0);
}`;

export const LOOSE_FS = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uAtlas;
uniform vec2 uCellSize;
uniform vec2 uAtlasSize;
uniform int uPart;
in vec2 vCorner;
flat in vec2 vSlot;
flat in vec4 vColor;
out vec4 outColor;
void main() {
  if (uPart == 0) {
    outColor = vColor;
    return;
  }
  // Half a pixel in, so a turned character never picks up its neighbour in the atlas.
  vec2 at = clamp(vCorner * uCellSize, vec2(0.5), uCellSize - 0.5);
  outColor = vColor * texture(uAtlas, (vSlot * uCellSize + at) / uAtlasSize).a;
}`;

/** Halves the image with a 4-tap box filter (13-tap would be smoother; this is plenty for text). */
export const DOWNSAMPLE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTexel; // 1 / source size
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 a = texture(uSource, vUv + uTexel * vec2(-1.0, -1.0));
  vec4 b = texture(uSource, vUv + uTexel * vec2( 1.0, -1.0));
  vec4 c = texture(uSource, vUv + uTexel * vec2(-1.0,  1.0));
  vec4 d = texture(uSource, vUv + uTexel * vec2( 1.0,  1.0));
  outColor = (a + b + c + d) * 0.25;
}`;

/** Separable 9-tap Gaussian, done in 5 fetches using linear filtering. */
export const BLUR_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uDirection; // texel step along the blur axis
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 sum = texture(uSource, vUv) * 0.2270270270;
  sum += texture(uSource, vUv + uDirection * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv - uDirection * 1.3846153846) * 0.3162162162;
  sum += texture(uSource, vUv + uDirection * 3.2307692308) * 0.0702702703;
  sum += texture(uSource, vUv - uDirection * 3.2307692308) * 0.0702702703;
  outColor = sum;
}`;

/** Background, cells, glow, scanlines and vignette, to the screen. */
export const COMPOSITE_FS = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uGlow0;
uniform sampler2D uGlow1;
uniform sampler2D uGlow2;
uniform vec3 uBackground;
uniform float uGlow;      // overall glow strength
uniform float uGlowTight; // weight of the small, tight halo vs the wide one, 0..1
uniform float uVignette;
uniform float uScanlines;
uniform float uLine;      // px between scanlines
uniform vec2 uResolution;
in vec2 vUv;
out vec4 outColor;

void main() {
  vec4 scene = texture(uScene, vUv);
  vec3 color = uBackground * (1.0 - scene.a) + scene.rgb;

  if (uGlow > 0.0) {
    vec3 glow =
        texture(uGlow0, vUv).rgb * (0.35 + 0.65 * uGlowTight) +
        texture(uGlow1, vUv).rgb * 0.55 +
        texture(uGlow2, vUv).rgb * (0.65 - 0.35 * uGlowTight);
    // Light adds up on a dark ground and means nothing on white paper.
    float dark = 1.0 - dot(uBackground, vec3(0.2126, 0.7152, 0.0722));
    // Eased and screened, so bright areas get richer instead of clipping to white.
    vec3 light = 1.0 - exp(-glow * uGlow * dark);
    color += light * (1.0 - color);
  }

  if (uScanlines > 0.0) {
    float wave = 0.5 + 0.5 * cos(6.2831853 * gl_FragCoord.y / uLine);
    color *= 1.0 - uScanlines * 0.55 * wave;
  }

  vec2 c = vUv - 0.5;
  c.x *= uResolution.x / uResolution.y;
  color *= 1.0 - uVignette * smoothstep(0.25, 1.1, length(c));

  // Tiny dither so dark gradients don't band.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  color += (n - 0.5) / 255.0;

  outColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}`;
