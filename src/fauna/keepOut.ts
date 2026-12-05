import type { Infrastructure } from '../data/eras';
import type { XZ } from '../data/geo/types';
import { memorialOf } from '../infrastructure/build';
import { corners } from '../infrastructure/parts';
import type { LandingPad } from '../terrain/landingPads';
import { keepOutOf, type FaunaSite, type KeepOut } from './site';

/** Clearance (m) around the memorial: 0.5 m past its footprint plus half a great egret's length. */
export const MEMORIAL_CLEAR = 1;

/**
 * Where the waders may not make their homes: the memorial's span along the east bank (2024), grown by
 * MEMORIAL_CLEAR. Empty in every era without a memorial, so the eight old eras keep their exact homes.
 */
export function faunaKeepOut(site: FaunaSite, infra: Infrastructure, pads: readonly [LandingPad, LandingPad], bridgeWay: readonly XZ[]): KeepOut[] {
  const m = memorialOf({ infra, pads, bridgeWay });
  return m ? [keepOutOf(site, corners(m), MEMORIAL_CLEAR)] : [];
}
