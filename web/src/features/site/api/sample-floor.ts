import type { FloorPlanImage } from '@/shared/floor-plan';
import sampleFloor from './sample-floor-3-12f.png';

/** 內建示範平面圖 */
export function sampleFloorImage(): FloorPlanImage {
  return {
    src: sampleFloor,
    width: 1515,
    height: 1080,
    alt: '3–12 樓平面圖',
  };
}
