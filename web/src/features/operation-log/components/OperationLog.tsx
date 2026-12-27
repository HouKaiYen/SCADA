import { useId, useState } from 'react';
import { ExportButton, exportSheet } from '@/features/record-export';
import {
  ListedCount,
  LoadEarlierButton,
  LoadError,
  LoadingBlock,
  PausedUpdates,
} from '@/shared/ui';
import { useRecordPages } from '../hooks/use-record-pages';
import { loadAllOperations, loadOperations } from '../api/operation-source';
import {
  actionText,
  reasonText,
  resultNames,
  results,
  sourceNames,
  sources,
  type OperationResult,
  type OperationSource,
  type RecordFilter,
} from '../model/operation-log';
import { operationColumns } from '../model/record-columns';
import { TargetFields } from './TargetFields';
import './operation-log.css';

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** 操作類：手動、排程與連動的每一次操作與結果，含該執行卻未執行的情況。 */
export function OperationLog() {
  const id = useId();
  const [filter, setFilter] = useState<RecordFilter>({});
  const { list, shown, paused, resume } = useRecordPages(
    ['operation-log', filter],
    (before) => loadOperations(filter, before),
  );
  const set = (next: Partial<RecordFilter>) =>
    setFilter({ ...filter, ...next });

  return (
    <div className="operation-log">
      <p className="hint">
        手動、排程與連動的每一次操作都會記錄，註明操作人或排程、連動名稱；該執行卻沒有執行（失敗、逾時、未執行、錯過執行）也會記錄原因，但不發警報。
      </p>
      <div className="filter-bar">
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
            {sources.map((source) => (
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
                {resultNames[result]}
              </option>
            ))}
          </select>
        </span>
        <TargetFields filter={filter} onChange={set} />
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
        <ExportButton
          content="operation-log"
          empty={!!list.data && shown.length === 0}
          load={async (context) => [
            exportSheet(
              '操作紀錄',
              operationColumns,
              await loadAllOperations(filter, context),
            ),
          ]}
        />
      </div>
      {!list.data ? (
        list.isError ? (
          <LoadError
            what="操作紀錄"
            error={list.error}
            onRetry={() => void list.refetch()}
          />
        ) : (
          <LoadingBlock what="操作紀錄" minHeight={200} />
        )
      ) : (
        <>
          <ListedCount
            className="operation-log__count"
            count={shown.length}
            hasMore={list.hasNextPage}
          >
            {paused && <PausedUpdates onResume={resume} />}
          </ListedCount>
          <div className="list-scroll">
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
                {shown.map((record) => {
                  const reason = reasonText(record);
                  return (
                    <tr
                      key={record.id}
                      data-result={resultNames[record.result]}
                    >
                      <td data-label="時間">{timeText(record.at)}</td>
                      <td data-label="來源">
                        <span
                          className="operation-log__source"
                          data-source={record.source}
                        >
                          {sourceNames[record.source]}
                        </span>
                      </td>
                      <td data-label="操作人／名稱">{record.actor}</td>
                      <td data-label="對象">{record.target}</td>
                      <td data-label="動作">{actionText(record)}</td>
                      <td data-label="結果">
                        <span
                          className="operation-log__result"
                          data-result={resultNames[record.result]}
                        >
                          {resultNames[record.result]}
                        </span>
                        {record.scheduledAt && (
                          <small>原定 {timeText(record.scheduledAt)}</small>
                        )}
                        {reason && <small>{reason}</small>}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={6}>沒有符合條件的紀錄。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <LoadEarlierButton list={list} busyLabel="讀取中…" />
        </>
      )}
    </div>
  );
}
