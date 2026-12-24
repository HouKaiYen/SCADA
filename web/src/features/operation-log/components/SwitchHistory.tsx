import { useQuery } from '@tanstack/react-query';
import { loadOperations } from '../api/operation-source';
import { actionText } from '../model/operation-log';

const switchActions = [
  'control.interlock-enable',
  'control.interlock-disable',
  'control.interlock-pause-all',
  'control.interlock-resume-all',
];

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** 最近的連動開關紀錄，取自伺服器的操作紀錄。 */
export function SwitchHistory() {
  const list = useQuery({
    queryKey: ['operation-log', 'interlock-switches'],
    // 規則與總開關的對象名稱都含「連動」
    queryFn: () => loadOperations({ source: 'manual', text: '連動' }),
    refetchInterval: 15_000,
  });
  const records = (list.data?.items ?? [])
    .filter(
      ({ action, result }) =>
        switchActions.includes(action) && result === 'success',
    )
    .slice(0, 10);
  return (
    <details className="automation__toggles" open={records.length > 0}>
      <summary>最近開關紀錄（{records.length}）</summary>
      {records.length === 0 ? (
        <p className="hint">
          {list.isError ? '開關紀錄讀取失敗。' : '尚無開關紀錄。'}
        </p>
      ) : (
        <ol>
          {records.map((record) => (
            <li key={record.id}>
              <time>{timeText(record.at)}</time>
              <strong>{record.actor}</strong>
              {actionText(record)}
              <span>
                {record.target === '連動總開關'
                  ? '所有連動（總開關）'
                  : record.target.replace(/^連動/, '')}
              </span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}
