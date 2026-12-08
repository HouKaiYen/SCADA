export const minimumMarkerSize = 24;
export const defaultMarkerBaseSize = 60;

export function markerSize({
  displayWidth,
  nativeWidth,
  baseSize,
}: {
  displayWidth: number;
  nativeWidth: number;
  baseSize: number;
}) {
  if (displayWidth <= 0 || nativeWidth <= 0) return baseSize;
  return Math.max(minimumMarkerSize, (baseSize * displayWidth) / nativeWidth);
}
