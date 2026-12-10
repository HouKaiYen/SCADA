import type { FloorPlanImage } from '../../../shared/floor-plan/FloorPlan';
import previewFloor from './preview-floor-3-12f.png';

/** 內建示範平面圖 */
export function previewFloorImage(): FloorPlanImage {
  return {
    src: previewFloor,
    width: 1515,
    height: 1080,
    alt: '3–12 樓平面圖',
  };
}
