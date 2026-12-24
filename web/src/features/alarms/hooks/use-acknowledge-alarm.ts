import { useMutation, useQueryClient } from '@tanstack/react-query';
import { alarmsKey } from '../api/alarm-queries';
import { acknowledgeAlarm } from '../api/alarm-source';

/** 確認警報並重新讀取清單。 */
export function useAcknowledgeAlarm(onDone?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acknowledgeAlarm(id),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: alarmsKey });
      onDone?.();
    },
  });
}
