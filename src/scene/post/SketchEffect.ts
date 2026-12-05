import { Effect, EffectAttribute } from 'postprocessing';
import * as THREE from 'three';

// The 1821 opening (story chapters spec §6.3): our scene drawn as dark-brown ink on warm paper, washing into colour.
// It must run after ToneMapping (display-range colour). It never samples inputBuffer at other texels (not a
// convolution effect). With lines it reads depth: depth edges from a 4-tap cross (Laplacian of 1/z: flat ground and
// water at grazing angles stay clean, silhouettes and folds ink), plus a light second voice of brightness edges from
// the pixel quad's own derivative (no taps). Declaring DEPTH makes postprocessing's EffectPass sort it ahead of Bloom
// and ToneMapping in a merged pass, so Post gives the lines variant its own pass. Without lines it declares nothing
// and merges at its place. Constants and why: docs/superpowers/notes/story-chapters-rulings.md, Task 9.
const frag = /* glsl */ `
uniform float uAmount; uniform vec3 uPaper; uniform vec3 uInk;

// One hash per pixel for the paper grain (Dave Hoskins' hash12: no sin, stable in mediump).
float paperHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

#ifdef LINES
float invZ(const in float d) { return -1.0 / getViewZ(d); }
#endif

void mainImage(const in vec4 inputColor, const in vec2 uv, MAIN_DEPTH out vec4 outputColor) {
  float a = uAmount;
  if (a <= 0.0) { outputColor = inputColor; return; }       // idle after the opening: one uniform branch, no taps
  vec3 scene = inputColor.rgb;
  float l = dot(scene, vec3(0.2126, 0.7152, 0.0722));

  // Paper: the warm tint with a little grain (2 px cells, like a laid paper's tooth); darker masses get a light wash.
  vec3 paper = uPaper * (0.965 + 0.07 * paperHash(floor(gl_FragCoord.xy * 0.5)));
  vec3 wash = paper * mix(WASH_DARK, 1.0, smoothstep(0.02, 0.4, l));

  float edge = 0.0;
#ifdef LINES
  vec2 o = texelSize * LINE_PX;
  float w = invZ(depth);
  float lap = abs(invZ(readDepth(uv - vec2(o.x, 0.0))) + invZ(readDepth(uv + vec2(o.x, 0.0))) - 2.0 * w)
            + abs(invZ(readDepth(uv - vec2(0.0, o.y))) + invZ(readDepth(uv + vec2(0.0, o.y))) - 2.0 * w);
  float dEdge = smoothstep(DEPTH_LO, DEPTH_HI, lap / max(w, 1e-6));
  float lEdge = smoothstep(LUMA_LO, LUMA_HI, fwidth(l) / (l + 0.06));
  // A hand draws the near things and leaves the distance to the wash.
  float near = 1.0 - smoothstep(FAR_FROM, FAR_TO, 1.0 / max(w, 1e-6));
  edge = max(dEdge * mix(FAR_INK, 1.0, near), lEdge * LUMA_WEIGHT * near);
#endif

  // Colour comes in pale first: paper → a pale, half-saturated wash of the scene → the scene itself. The ink stays
  // through the pale stage and lifts last.
  vec3 pale = mix(mix(vec3(l), scene, 0.55), paper, 0.5);
  vec3 base = mix(mix(scene, pale, smoothstep(0.0, 0.6, a)), wash, smoothstep(0.45, 1.0, a));
  float ink = edge * INK_OPACITY * smoothstep(0.1, 0.55, a);
  outputColor = vec4(mix(base, uInk, ink), inputColor.a);
}`;

/** sRGB display colour → the linear values the effect chain works in (the pass encodes to sRGB at the end). */
const linear = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);

/** Shader constants (tuned on Shore and Ride; see the rulings note). */
const CONSTANTS: [string, string][] = [
  ['LINE_PX', '1.0'], ['DEPTH_LO', '0.06'], ['DEPTH_HI', '0.25'],
  ['LUMA_LO', '0.4'], ['LUMA_HI', '1.0'], ['LUMA_WEIGHT', '0.3'], ['FAR_FROM', '150.0'], ['FAR_TO', '600.0'],
  ['FAR_INK', '0.3'], ['INK_OPACITY', '0.85'],
];

export class SketchEffect extends Effect {
  /** `camera`: the scene camera. The EffectPass supplies its near/far and PERSPECTIVE_CAMERA to the depth helpers. */
  constructor(_camera: THREE.Camera, lines: boolean) {
    // Without lines the shader takes no depth parameter, so postprocessing binds no depth for it.
    super('SketchEffect', frag.replace('MAIN_DEPTH', lines ? 'const in float depth,' : ''), {
      attributes: lines ? EffectAttribute.DEPTH : EffectAttribute.NONE,
      // Without ink the wash carries the drawing alone, so its darks go deeper (a brush-and-wash sketch).
      defines: new Map<string, string>([...CONSTANTS, ['WASH_DARK', lines ? '0.74' : '0.5'], ...(lines ? [['LINES', '1'] as [string, string]] : [])]),
      uniforms: new Map<string, THREE.Uniform>([
        ['uAmount', new THREE.Uniform(0)],
        ['uPaper', new THREE.Uniform(linear(0.93, 0.88, 0.76))],
        ['uInk', new THREE.Uniform(linear(0.24, 0.15, 0.08))],
      ]),
    });
  }
  /** 1 = ink on paper, 0 = the normal look (clamped). */
  setAmount(a: number) { this.uniforms.get('uAmount')!.value = Math.min(1, Math.max(0, a)); }
}
