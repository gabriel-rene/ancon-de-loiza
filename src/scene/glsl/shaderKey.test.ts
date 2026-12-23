import { describe, expect, it } from 'vitest';
import { keyed, shaderKey } from './shaderKey';

describe('shaderKey', () => {
  it('gives the same key for the same sources and a different key for different sources', () => {
    expect(shaderKey('a', 'b')()).toBe(shaderKey('a', 'b')());
    expect(shaderKey('a', 'b')()).not.toBe(shaderKey('a', 'c')());
    expect(shaderKey('ab', '')()).not.toBe(shaderKey('a', 'b')());
  });
  it('keyed() adds a cacheKey and keeps one that is already there', () => {
    const own = () => 'mine';
    expect(keyed({ vertexShader: 'v' }).cacheKey()).toBe(shaderKey('v')());
    expect(keyed({ vertexShader: 'v', cacheKey: own }).cacheKey).toBe(own);
  });
});
