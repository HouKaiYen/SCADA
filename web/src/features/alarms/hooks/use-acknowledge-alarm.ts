import { useMutation, useQueryClient } from '@tanstack/react-query';
import { alarmsKey } from '../api/alarm-queries';
import { acknowledgeAlarm } from '../api/alarm-source';

/** 確認警報並重新讀取清單。 */
export function useAcknowledgeAlarm(onDone?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acknowledgeAlarm(id),
    onSuccess: () => {
      // 回傳重新讀取的結果，讓 mutateAsync 等到清單更新後才結束
      const refreshed = client.invalidateQueries({ queryKey: alarmsKey });
      onDone?.();
      return refreshed;
    },
  });
}
