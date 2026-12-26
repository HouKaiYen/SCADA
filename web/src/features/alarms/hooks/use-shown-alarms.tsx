import { useState } from 'react';

const step = 100;

/** 警報很多時分批顯示：先畫前 100 則，其餘按下才加，避免整頁畫面變慢。 */
export function useShownAlarms<T>(alarms: readonly T[] | undefined) {
  const [limit, setLimit] = useState(step);
  const remaining = Math.max(0, (alarms?.length ?? 0) - limit);
  return {
    shown: alarms?.slice(0, limit),
    more: remaining > 0 && (
      <button type="button" onClick={() => setLimit(limit + step)}>
        再顯示 {Math.min(step, remaining)} 則（還有 {remaining} 則）
      </button>
    ),
  };
}
