import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import type * as THREE from 'three';

declare global {
  interface Window {
    __ANCON_PERF__?: { frames: number[] };
    /** ?debug=1 / ?perf=1: the renderer's live resource counts (renderer.info), for leak probes. */
    __ANCON_GL__?: THREE.WebGLInfo;
    /** ?debug=1 / ?perf=1: the live renderer, scene and camera, for scripts/dev/profile.mjs (cost per part). */
    __ANCON_THREE__?: { gl: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.Camera };
  }
}

/** ?perf=1: records frame times (ms) for scripts/dev/perf.mjs. */
export function FrameSampler() {
  const perf = (window.__ANCON_PERF__ ??= { frames: [] });
  useFrame((_, dt) => {
    perf.frames.push(dt * 1000);
    if (perf.frames.length > 6000) perf.frames.splice(0, 1000);
  });
  return null;
}

/** ?debug=1 / ?perf=1: exposes renderer.info as window.__ANCON_GL__ (memory.geometries/textures, programs). */
export function RendererInfo() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    window.__ANCON_GL__ = gl.info;
    window.__ANCON_THREE__ = { gl, scene, camera };
    return () => { delete window.__ANCON_GL__; delete window.__ANCON_THREE__; };
  }, [gl, scene, camera]);
  return null;
}
