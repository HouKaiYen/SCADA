import { useEffect } from 'react';

/** 告知外層是否有未儲存的內容；離開畫面時清除。 */
export function useDirtyReport(
  dirty: boolean,
  onDirtyChange?: (dirty: boolean) => void,
) {
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);
}
