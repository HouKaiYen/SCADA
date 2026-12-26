import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { pointAlarmsQuery } from '../api/alarm-queries';
import { pointAlarms } from '../model/point-alarms';
import { useAcknowledgeAlarm } from './use-acknowledge-alarm';

/**
 * 畫面上點位的警報狀態與確認，只讀取這些點位的警報。
 * 狀態只來自伺服器，確認被伺服器接受並重新讀取後才改變。
 */
export function usePointAlarms(
  pointIds: readonly string[],
  { enabled = true } = {},
) {
  const { data } = useQuery({
    ...pointAlarmsQuery(pointIds),
    enabled: enabled && pointIds.length > 0,
  });
  const { data: session } = useQuery({ ...sessionQuery, enabled });
  const { mutateAsync } = useAcknowledgeAlarm();
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const byPoint = useMemo(() => pointAlarms(data ?? []), [data]);

  async function acknowledge(ids: readonly string[]) {
    const without = (current: ReadonlySet<string>) =>
      new Set([...current].filter((id) => !ids.includes(id)));
    setSending((current) => new Set([...current, ...ids]));
    setFailed(without);
    const results = await Promise.allSettled(ids.map((id) => mutateAsync(id)));
    setFailed(
      (current) =>
        new Set([
          ...current,
          ...ids.filter((_, index) => results[index].status === 'rejected'),
        ]),
    );
    setSending(without);
  }

  return {
    byPoint,
    /** 沒有確認權限時為 undefined，不顯示確認按鈕 */
    acknowledge: session?.canControl
      ? (ids: readonly string[]) => void acknowledge(ids)
      : undefined,
    isSending: (ids: readonly string[]) => ids.some((id) => sending.has(id)),
    hasFailed: (ids: readonly string[]) => ids.some((id) => failed.has(id)),
  };
}
