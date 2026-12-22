/**
 * three-custom-shader-material hashes both shader sources every time three looks a program up, and three does that
 * for each material in each render pass (the mirror, the shadow map and the main view key different programs):
 * about 1 ms of every frame. With a `cacheKey` it skips the hash. One key per distinct source pair, made once.
 */
const keys = new Map<string, string>();
export function shaderKey(vertexShader = '', fragmentShader = ''): () => string {
  const src = `${vertexShader}\u0000${fragmentShader}`;
  let k = keys.get(src);
  if (k === undefined) { k = `csm:${keys.size}`; keys.set(src, k); }
  const key = k;
  return () => key;
}

/** CustomShaderMaterial parameters with the `cacheKey` filled in: `new CustomShaderMaterial(keyed({ ... }))`. */
export function keyed<P extends { vertexShader?: string; fragmentShader?: string; cacheKey?: () => string }>(p: P): P & { cacheKey: () => string } {
  return { ...p, cacheKey: p.cacheKey ?? shaderKey(p.vertexShader, p.fragmentShader) };
}
