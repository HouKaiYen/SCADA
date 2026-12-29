export type SetpointLimits = { min?: number; max?: number };

const round = (value: number, decimals: number) =>
  Number(value.toFixed(Math.max(0, Math.min(decimals, 6))));

/** 判斷待送出的設定值：是否為合法數字、是否在上下限內、是否與目前設定不同。 */
export function evaluateDraft(
  draft: string,
  current: number,
  decimals: number,
  limits: SetpointLimits = {},
): { valid: boolean; value: number; changed: boolean } {
  const text = draft.trim();
  const parsed = Number(text);
  if (text === '' || !Number.isFinite(parsed))
    return { valid: false, value: current, changed: false };
  const value = round(parsed, decimals);
  const inRange =
    (limits.min === undefined || value >= limits.min) &&
    (limits.max === undefined || value <= limits.max);
  return {
    valid: inRange,
    value,
    changed: value !== round(current, decimals),
  };
}

/** 以步距調整待送出值；草稿無效時以目前設定為基準。 */
export function stepDraft(
  draft: string,
  current: number,
  step: number,
  decimals: number,
  direction: 1 | -1,
): string {
  const base = Number(draft);
  const start = draft.trim() !== '' && Number.isFinite(base) ? base : current;
  return round(start + step * direction, decimals).toFixed(
    Math.max(0, Math.min(decimals, 6)),
  );
}
