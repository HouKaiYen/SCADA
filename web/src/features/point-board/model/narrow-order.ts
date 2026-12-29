/**
 * 窄螢幕不套用格線位置時的排列順序：由上到下、同一列由左到右，未指定位置的排在最後。
 * 有指定位置的項目不受 CSS order 影響，因此寬螢幕的版面不變。
 */
export const narrowOrder = (rect: object) =>
  'x' in rect && 'y' in rect ? Number(rect.y) * 100 + Number(rect.x) : 1e6;
