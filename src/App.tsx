import { StatsGl } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import * as THREE from 'three';
import { QUALITY } from './quality';
import { Cameras } from './scene/Cameras';
import { FrameSampler, RendererInfo } from './scene/FrameSampler';
import { QualityGovernor } from './scene/QualityGovernor';
import { ReadySignal } from './scene/ReadySignal';
import { ShaderWarmup } from './scene/ShaderWarmup';
import { World } from './scene/World';
import { useStore } from './state/store';
import { Timeline } from './ui/Timeline';
import { SoundGate } from './sound/SoundGate';
import { Brand } from './ui/Brand';
import { DragHint } from './ui/DragHint';
import { DipFrameSignal, EraAnnouncer, EraDipOverlay } from './ui/EraDip';
import { FpsReadout } from './ui/FpsReadout';
import { SceneBoundary } from './ui/SceneBoundary';
import { SceneFrame } from './ui/SceneFrame';
import { SkipLink } from './ui/SkipLink';
import { TitleCard } from './ui/TitleCard';
import { Toolbar } from './ui/Toolbar';
import { useCanvasDpr } from './ui/useCanvasDpr';
import { useIdle } from './ui/useIdle';

const DebugPanel = lazy(() => import('./ui/DebugPanel').then((m) => ({ default: m.DebugPanel })));

export function App() {
  const q = QUALITY[useStore((s) => s.quality)];
  const dpr = useCanvasDpr(q);
  const debug = useStore((s) => s.debug);
  const perf = useStore((s) => s.perf);
  const lang = useStore((s) => s.lang);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useIdle();
  // No frames until the shaders are built (ShaderWarmup): a frame before that links them one by one on the main thread.
  const [warm, setWarm] = useState(false);
  const onWarm = useCallback(() => setWarm(true), []);
  return (
    <>
      <SkipLink />
      <header><Brand /><Toolbar /></header>
      <main>
        <div className="scrim" aria-hidden="true" />
        <TitleCard />
        <SceneBoundary>
          <SceneFrame>
            <Canvas
              frameloop={warm ? 'always' : 'never'}
              dpr={dpr}
              shadows={q.shadowMap > 0 ? 'percentage' : false}
              camera={{ fov: 42, near: 1.5, far: 40000, position: [600, 450, 700] }}
              gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping }}
            >
              <World />
              <ShaderWarmup onDone={onWarm} />
              <Cameras />
              <ReadySignal />
              <DipFrameSignal />
              <QualityGovernor />
              <SoundGate />
              {debug && <StatsGl className="stats-gl" />}
              {perf && <FrameSampler />}
              {(debug || perf) && <RendererInfo />}
            </Canvas>
          </SceneFrame>
          <EraDipOverlay />
        </SceneBoundary>
        <DragHint />
      </main>
      <EraAnnouncer />
      <Timeline />
      {debug && <Suspense fallback={null}><DebugPanel /></Suspense>}
      <FpsReadout />
    </>
  );
}
