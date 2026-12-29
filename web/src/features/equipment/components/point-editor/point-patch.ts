import type { Decoding, Point } from '@/features/equipment/model/equipment';

/** 點位設定欄位回寫的方式。 */
export type PointPatch = {
  patch: (values: Partial<Point>) => void;
  patchDecode: (values: Partial<Decoding>) => void;
};
