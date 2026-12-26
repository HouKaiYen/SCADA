import { useCallback, useRef } from 'react';
import { confirmDiscard } from '@/shared/ui';

/** 切換分頁或選項前，有未儲存的變更時先詢問。 */
export function useLeaveGuard() {
  const dirty = useRef(false);
  const onDirtyChange = useCallback((value: boolean) => {
    dirty.current = value;
  }, []);
  const canLeave = useCallback(
    (): true | Promise<boolean> => !dirty.current || confirmDiscard(),
    [],
  );
  return { onDirtyChange, canLeave };
}
