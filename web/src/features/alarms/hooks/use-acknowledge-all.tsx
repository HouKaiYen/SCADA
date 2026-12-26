import { useMutation, useQueryClient } from '@tanstack/react-query';
import { confirmAction, Toast } from '@/shared/ui';
import { alarmCountsQuery, alarmsKey } from '../api/alarm-queries';
import { acknowledgeAlarms, type AlarmScope } from '../api/alarm-source';
import { unacknowledgedCount } from '../model/alarm-counts';

/**
 * 確認範圍內全部未確認的警報，包含尚未載入清單的。
 * 先取得當下的則數讓使用者核對，送出時帶回同一時間點，之後發生的警報不受影響。
 */
export function useAcknowledgeAll(scope: AlarmScope, scopeName: string) {
  const client = useQueryClient();
  const run = useMutation({
    mutationFn: async () => {
      const counts = await client.fetchQuery({
        ...alarmCountsQuery(scope),
        staleTime: 0,
      });
      if (!counts.through) return 0;
      const levels = counts.levels
        .filter(({ unacknowledged }) => unacknowledged > 0)
        .map(({ level, unacknowledged }) => `${level} ${unacknowledged} 則`);
      const accepted = await confirmAction({
        action: '全部確認',
        message: `${scopeName}共 ${unacknowledgedCount(counts)} 則未確認警報：\n${levels.join('\n')}\n\n確認後會停止所有操作席的提醒，仍在觸發的警報會留在清單。`,
      });
      return accepted ? acknowledgeAlarms(scope, counts.through) : undefined;
    },
    onSuccess: (acknowledged) =>
      acknowledged === undefined
        ? undefined
        : client.invalidateQueries({ queryKey: alarmsKey }),
  });
  return {
    acknowledgeAll: () => run.mutate(),
    pending: run.isPending,
    notice: run.isError ? (
      <Toast
        key={run.submittedAt}
        tone="error"
        sticky
        title="全部確認失敗，請再試一次。"
        onClose={() => run.reset()}
      />
    ) : (
      run.data !== undefined && (
        <Toast
          key={run.submittedAt}
          title={`已確認 ${run.data} 則警報`}
          onClose={() => run.reset()}
        />
      )
    ),
  };
}
