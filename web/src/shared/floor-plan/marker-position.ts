export type MarkerPosition = { readonly x: number; readonly y: number };
type Size = { readonly width: number; readonly height: number };

function clampAxis(value: number, length: number, markerSize: number) {
  const margin = Math.min(50, length > 0 ? (markerSize / 2 / length) * 100 : 0);
  const clamped = Math.min(100 - margin, Math.max(margin, value));
  return Math.round(clamped * 100) / 100;
}

/** 依像素位移計算新位置（%），整個標記保持在圖面內。 */
export function moveMarker(
  start: MarkerPosition,
  offset: { readonly dx: number; readonly dy: number },
  plan: Size,
  markerSize: number,
): MarkerPosition {
  if (plan.width <= 0 || plan.height <= 0) return start;
  return {
    x: clampAxis(
      start.x + (offset.dx / plan.width) * 100,
      plan.width,
      markerSize,
    ),
    y: clampAxis(
      start.y + (offset.dy / plan.height) * 100,
      plan.height,
      markerSize,
    ),
  };
}
