import { useEffect, useEffectEvent } from 'react';
import { useBlocker } from 'react-router';
import { ConfirmDialog } from './ConfirmDialog';

/** 有未儲存的變更時，換頁前先確認；關閉或重新整理由瀏覽器確認。 */
export function LeaveGuard({
  isDirty,
  message,
  onLeave,
}: {
  isDirty: () => boolean;
  message: string;
  /** 確認放棄後、換頁前呼叫 */
  onLeave?: () => void;
}) {
  const leave = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty() &&
      currentLocation.pathname + currentLocation.search !==
        nextLocation.pathname + nextLocation.search,
  );
  const onBeforeUnload = useEffectEvent((event: BeforeUnloadEvent) => {
    if (isDirty()) event.preventDefault();
  });
  useEffect(() => {
    const listener = (event: BeforeUnloadEvent) => onBeforeUnload(event);
    window.addEventListener('beforeunload', listener);
    return () => window.removeEventListener('beforeunload', listener);
  }, []);
  if (leave.state !== 'blocked') return null;
  return (
    <ConfirmDialog
      action="放棄並離開"
      message={message}
      danger
      onAnswer={(accepted) => {
        if (accepted) {
          onLeave?.();
          leave.proceed();
        } else leave.reset();
      }}
    />
  );
}
