import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AlarmLevel } from '@/features/equipment';
import { ConflictError } from '@/shared/api';
import {
  alarmReactionsQuery,
  saveAlarmReactions,
} from '../api/alarm-reactions';
import { defaultReactions } from '../api/alarm-store';
import { useAlarmReactionsSync } from '../hooks/use-alarm-reactions';
import { AlarmReactionTable } from './AlarmReactionTable';

/** 「發生時的反應」：全案場共用，勾選即存到伺服器；失敗時回到伺服器的內容。 */
export function AlarmReactionSettings({
  onTry,
}: {
  onTry: (level: AlarmLevel) => void;
}) {
  const client = useQueryClient();
  useAlarmReactionsSync();
  const { data, isError } = useQuery(alarmReactionsQuery);
  const { queryKey } = alarmReactionsQuery;
  const save = useMutation({
    mutationFn: saveAlarmReactions,
    onMutate: () => client.cancelQueries({ queryKey }),
    onSuccess: (stored) => client.setQueryData(queryKey, stored),
    onError: () => client.invalidateQueries({ queryKey }),
  });
  const reactions =
    (save.isPending ? save.variables : data)?.reactions ?? defaultReactions;
  const { popup, sound } = reactions.重大;
  return (
    <AlarmReactionTable
      reactions={reactions}
      // 沒有版本號不能儲存；儲存中再改會拿舊版本送出
      disabled={!data || save.isPending}
      onChange={(next) => {
        if (data) save.mutate({ revision: data.revision, reactions: next });
      }}
      onTry={onTry}
    >
      {!popup && sound === 'none' && (
        <p className="field-error">
          重大警報沒有任何提醒：所有監控電腦都不會主動提醒重大警報。
        </p>
      )}
      {!data && isError && (
        <p className="field-error" role="alert">
          讀不到目前的設定，暫時無法修改；請確認連線後重新整理。
        </p>
      )}
      {save.isError && (
        <p className="field-error" role="alert">
          {save.error instanceof ConflictError
            ? '設定已被他人修改，已換成最新內容。'
            : `儲存失敗，已還原：${save.error.message}`}
        </p>
      )}
      <output className="hint">
        {save.isSuccess && '已儲存發生時的反應。'}
      </output>
    </AlarmReactionTable>
  );
}
