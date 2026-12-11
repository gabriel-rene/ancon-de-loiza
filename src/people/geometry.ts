// src/people/geometry.ts
/** Figure detail tiers: 'hi' near the camera, 'lo' beyond (Look §4). The body itself is `buildBody` (body.ts). */
export type Detail = 'hi' | 'lo';
/** Triangle budgets for one figure (the whole skinned body, every optional piece): near people, and distant ones. */
export const FIGURE_TRI_BUDGET_HI = 6500, FIGURE_TRI_BUDGET_LO = 1000;
