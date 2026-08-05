export interface Detection {
  classId: number;
  className: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
  w: number;
  h: number;
  /** Estimated diseased-pixel ratio inside this detected leaf box. */
  infectionRatio?: number;
}
