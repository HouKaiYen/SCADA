import type { FloorPlanImage } from '../../../shared/floor-plan/FloorPlan';
import previewFloor from './preview-floor-3-12f.png';

export const previewFloors = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export function previewFloorImage(floor?: number): FloorPlanImage {
  return {
    src: previewFloor,
    width: 1515,
    height: 1080,
    alt: floor === undefined ? '3–12 樓平面圖' : `${floor} 樓平面圖`,
  };
}
