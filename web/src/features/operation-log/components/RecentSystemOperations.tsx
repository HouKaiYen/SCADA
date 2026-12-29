import { useQuery } from '@tanstack/react-query';
import { shortDateTime } from '@/shared/lib';
import { loadSystemOperations } from '../api/audit-source';
import { actorText, operationName } from '../model/audit-records';
import './recent-operations.css';

/** 系統設定頁的最近操作。開機自動啟動的對象名稱帶有開啟或關閉，直接顯示。 */
export function RecentSystemOperations() {
  const list = useQuery({
    queryKey: ['audit', 'system'],
    queryFn: () => loadSystemOperations(),
    refetchInterval: 15_000,
  });
  return (
    <section className="panel" aria-labelledby="system-operations">
      <h2 id="system-operations">最近操作</h2>
      {!list.data?.length ? (
        <p className="hint">
          {list.isPending
            ? '讀取中…'
            : list.isError
              ? '最近操作讀取失敗。'
              : '尚無紀錄。'}
        </p>
      ) : (
        <ol className="recent-operations">
          {list.data.map((entry) => (
            <li key={entry.id}>
              <time dateTime={entry.occurredAt}>
                {shortDateTime(entry.occurredAt)}
              </time>
              <span>
                {(entry.operation === 'startup-setting.update' &&
                  entry.targetName) ||
                  operationName(entry.operation)}
              </span>
              <span>{actorText(entry.actor)}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
