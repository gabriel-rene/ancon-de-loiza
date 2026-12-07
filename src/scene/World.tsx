import { useEffect } from 'react';
import { QUALITY } from '../quality';
import { setRelief } from '../shape/relief';
import { useEra, useStore } from '../state/store';
import { Backdrop } from './Backdrop';
import { Post } from './post/Post';
import { SkyAndLight } from './SkyAndLight';
import { Terrain } from './Terrain';
import { useSun } from './useSun';
import { useWorldFields } from './useWorldFields';
import { Water } from './water/Water';
import { Vegetation } from '../vegetation/Vegetation';
import { Ancon } from '../ancon/Ancon';
import { Infrastructure } from '../infrastructure/Infrastructure';
import { Town } from '../town/TownMeshes';
import { BridgeTrafficMesh } from '../traffic/BridgeTrafficMesh';
import { Fauna } from '../fauna/Fauna';
import { NeighboursMesh } from '../community/NeighboursMesh';

export function World() {
  const { near, far } = useWorldFields();
  const q = QUALITY[useStore((s) => s.quality)];
  useEffect(() => { setRelief(q.relief); }, [q.relief]);
  const sun = useSun();
  const era = useEra();
  const frozen = useStore((s) => s.frozen);
  const showAncon = useStore((s) => s.showAncon);
  return (
    <>
      <SkyAndLight sun={sun} shadowMap={q.shadowMap} shadowHalf={q.shadowHalf} />
      <Backdrop />
      <Terrain near={near} far={far} shadows={q.shadowMap > 0} sun={sun} />
      <Vegetation near={near} far={far} era={era} q={q} bankOffset={era.river.bankOffset.value} />
      <Infrastructure near={near} era={era} castShadow={q.shadowMap > 0} sun={sun} />
      <Town near={near} era={era} castShadow={q.shadowMap > 0} />
      <Fauna near={near} era={era} q={q} castShadow={q.shadowMap > 0} />
      {era.infrastructure.station.value === 'museum' && <NeighboursMesh near={near} era={era} n={q.community.neighbours} />}
      {era.infrastructure.bridge.value === 'open' && <BridgeTrafficMesh near={near} era={era} n={q.traffic.bridgeCars} castShadow={q.shadowMap > 0} />}
      {showAncon && <Ancon near={near} era={era} q={q} frozen={frozen} castShadow={q.shadowMap > 0} />}
      <Water near={near} far={far} sun={sun} flow={era.river.flow.value} reflScale={q.reflScale} frozen={frozen} />
      <Post sun={sun} ao={q.ao} sketch={era.id === '1821'} sketchLines={q.sketchLines} />
    </>
  );
}
