/**
 * Near and far (Look §4): a thing is drawn `hi` within LOD_NEAR m of the main camera and `lo` beyond, with LOD_BAND m of
 * hysteresis so nothing flickers on the line: it turns `lo` only past LOD_NEAR + LOD_BAND and back `hi` only under
 * LOD_NEAR. Between the two it keeps the state it had. Shared by the cars (TrafficSet) and the people (FigureBatch).
 */
export const LOD_NEAR = 30, LOD_BAND = 3;
/** Whether something `d` m from the camera is far, given whether it was far last frame. */
export const isFar = (d: number, wasFar: boolean) => (wasFar ? d >= LOD_NEAR : d > LOD_NEAR + LOD_BAND);
