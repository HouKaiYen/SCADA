import { useId, useState } from 'react';
import {
  filterRecords,
  loadRecords,
  results,
  sourceNames,
  type OperationResult,
  type OperationSource,
  type RecordFilter,
} from '../model/operation-log';
import './operation-log.css';

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** 操作紀錄：手動、排程與連動的每一次操作與結果，含該執行卻未執行的情況。 */
export function OperationLog() {
  const id = useId();
  const [records] = useState(loadRecords);
  const [filter, setFilter] = useState<RecordFilter>({});
  const shown = filterRecords(records, filter);
  const set = (next: Partial<RecordFilter>) =>
    setFilter({ ...filter, ...next });

  return (
    <section className="panel operation-log">
      <h2>操作紀錄</h2>
      <p className="hint">
        手動、排程與連動的每一次操作都會記錄，註明操作人或排程、連動名稱；該執行卻沒有執行（失敗、逾時、未執行、錯過執行）也會記錄原因，但不發警報。
      </p>
      <div className="operation-log__filters">
        <span className="rule-field">
          <label htmlFor={`${id}-source`}>來源</label>
          <select
            id={`${id}-source`}
            value={filter.source ?? ''}
            onChange={(event) =>
              set({
                source: (event.target.value || undefined) as
                  OperationSource | undefined,
              })
            }
          >
            <option value="">全部</option>
            {(['manual', 'schedule', 'rule'] as const).map((source) => (
              <option key={source} value={source}>
                {sourceNames[source]}
              </option>
            ))}
          </select>
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-result`}>結果</label>
          <select
            id={`${id}-result`}
            value={filter.result ?? ''}
            onChange={(event) =>
              set({
                result: (event.target.value || undefined) as
                  OperationResult | undefined,
              })
            }
          >
            <option value="">全部</option>
            {results.map((result) => (
              <option key={result} value={result}>
                {result}
              </option>
            ))}
          </select>
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-from`}>從</label>
          <input
            id={`${id}-from`}
            type="date"
            value={filter.from ?? ''}
            onChange={(event) => set({ from: event.target.value || undefined })}
          />
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-to`}>到</label>
          <input
            id={`${id}-to`}
            type="date"
            value={filter.to ?? ''}
            onChange={(event) => set({ to: event.target.value || undefined })}
          />
        </span>
        <span className="rule-field operation-log__search">
          <label htmlFor={`${id}-text`}>搜尋</label>
          <input
            id={`${id}-text`}
            type="search"
            placeholder="操作人、排程或連動名稱、設備"
            value={filter.text ?? ''}
            onChange={(event) => set({ text: event.target.value })}
          />
        </span>
        <button type="button" onClick={() => setFilter({})}>
          清除條件
        </button>
      </div>
      <p className="operation-log__count" aria-live="polite">
        共 {shown.length} 筆
      </p>
      <table className="operation-log__table">
        <thead>
          <tr>
            <th scope="col">時間</th>
            <th scope="col">來源</th>
            <th scope="col">操作人／名稱</th>
            <th scope="col">對象</th>
            <th scope="col">動作</th>
            <th scope="col">結果</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((record) => (
            <tr key={record.id} data-result={record.result}>
              <td>{timeText(record.time)}</td>
              <td>
                <span
                  className="operation-log__source"
                  data-source={record.source}
                >
                  {sourceNames[record.source]}
                </span>
              </td>
              <td>{record.actor}</td>
              <td>{record.target}</td>
              <td>{record.action}</td>
              <td>
                <span
                  className="operation-log__result"
                  data-result={record.result}
                >
                  {record.result}
                </span>
                {record.scheduledAt && (
                  <small>原定 {timeText(record.scheduledAt)}</small>
                )}
                {record.reason && <small>{record.reason}</small>}
              </td>
            </tr>
          ))}
          {shown.length === 0 && (
            <tr>
              <td colSpan={6}>沒有符合條件的紀錄。</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}
