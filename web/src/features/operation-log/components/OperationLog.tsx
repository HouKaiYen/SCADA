import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { loadOperations } from '../api/operation-source';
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
  const list = useInfiniteQuery({
    queryKey: ['operation-log', filter],
    queryFn: ({ pageParam }) => loadOperations(filter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  });
  const shown = list.data?.pages.flatMap(({ items }) => items) ?? [];
  const set = (next: Partial<RecordFilter>) =>
    setFilter({ ...filter, ...next });
  const subsystems = siteInfo().enabledSubsystems;
  // 操作人員只有看過的頁面有設備清單；沒有可選的設備時不顯示設備篩選
  const equipment = loadEquipmentData().equipment.filter(
    (item) => !filter.subsystem || item.subsystemId === filter.subsystem,
  );

  return (
    <div className="operation-log">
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
        <span className="rule-field">
          <label htmlFor={`${id}-subsystem`}>子系統</label>
          <select
            id={`${id}-subsystem`}
            value={filter.subsystem ?? ''}
            onChange={(event) =>
              set({
                subsystem: event.target.value || undefined,
                equipment: undefined,
              })
            }
          >
            <option value="">全部</option>
            {subsystems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </span>
        {equipment.length > 0 && (
          <span className="rule-field">
            <label htmlFor={`${id}-equipment`}>設備</label>
            <select
              id={`${id}-equipment`}
              value={filter.equipment ?? ''}
              onChange={(event) =>
                set({ equipment: event.target.value || undefined })
              }
            >
              <option value="">全部</option>
              {equipment.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </span>
        )}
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
          <p className="operation-log__count" aria-live="polite">
            {list.hasNextPage
              ? `已列出 ${shown.length} 筆，還有更早的紀錄`
              : `共 ${shown.length} 筆`}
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
              {shown.map((record) => {
                const reason = reasonText(record);
                return (
                  <tr key={record.id} data-result={resultNames[record.result]}>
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
          {list.hasNextPage && (
            <button
              type="button"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              {list.isFetchingNextPage ? '讀取中…' : '載入更早的紀錄'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
