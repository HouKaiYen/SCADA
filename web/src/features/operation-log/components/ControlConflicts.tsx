import {
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useId, useState } from 'react';
import { ExportButton, exportSheet } from '@/features/record-export';
import { pauseWhenPaged, showLatestPage } from '@/shared/api';
import { LoadError, LoadingBlock, PausedUpdates } from '@/shared/ui';
import { loadAllConflicts, loadConflicts } from '../api/conflict-source';
import {
  conflictReason,
  valueOf,
  withinOptions,
  type ConflictCommand,
  type ConflictFilter,
} from '../model/control-conflicts';
import { sourceNames } from '../model/operation-log';
import { conflictColumns } from '../model/record-columns';
import { TargetFields } from './TargetFields';
import './operation-log.css';

const defaults: ConflictFilter = { within: 600 };

const timeText = (iso: string) =>
  new Date(iso).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

/** 手動、排程與連動在短時間內互相改掉對方控制的紀錄與原因。 */
export function ControlConflicts() {
  const id = useId();
  const [filter, setFilter] = useState(defaults);
  const client = useQueryClient();
  const queryKey = ['control-conflicts', filter];
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => loadConflicts(filter, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next ?? undefined,
    placeholderData: keepPreviousData,
    ...pauseWhenPaged(15_000),
  });
  const paused = (list.data?.pages.length ?? 0) > 1;
  const shown = list.data?.pages.flatMap(({ items }) => items) ?? [];

  return (
    <div className="operation-log">
      <p className="hint">
        手動、排程、連動與需量卸載沒有優先順序，以最後一次控制為準。同一個設備在短時間內被不同來源改成不同的值時，會列在這裡並說明原因。
      </p>
      <div className="filter-bar">
        <span className="rule-field">
          <label htmlFor={`${id}-within`}>相隔時間</label>
          <select
            id={`${id}-within`}
            value={filter.within}
            onChange={(event) =>
              setFilter({ ...filter, within: Number(event.target.value) })
            }
          >
            {withinOptions.map(([seconds, name]) => (
              <option key={seconds} value={seconds}>
                {name}內
              </option>
            ))}
          </select>
        </span>
        <TargetFields
          filter={filter}
          onChange={(next) => setFilter({ ...filter, ...next })}
        />
        <button type="button" onClick={() => setFilter(defaults)}>
          清除條件
        </button>
        <ExportButton
          content="control-conflicts"
          empty={!!list.data && shown.length === 0}
          load={async (context) => [
            exportSheet(
              '控制衝突',
              conflictColumns,
              await loadAllConflicts(filter, context),
            ),
          ]}
        />
      </div>
      {!list.data ? (
        list.isError ? (
          <LoadError
            what="控制衝突"
            error={list.error}
            onRetry={() => void list.refetch()}
          />
        ) : (
          <LoadingBlock what="控制衝突" minHeight={200} />
        )
      ) : (
        <>
          <p className="operation-log__count" aria-live="polite">
            {list.hasNextPage
              ? `已列出 ${shown.length} 筆，還有更早的紀錄`
              : `共 ${shown.length} 筆`}
            {paused && (
              <PausedUpdates
                onResume={() => void showLatestPage(client, queryKey)}
              />
            )}
          </p>
          <div className="list-scroll">
            <table className="operation-log__table">
              <thead>
                <tr>
                  <th scope="col">對象</th>
                  <th scope="col">先後控制</th>
                  <th scope="col">原因與結果</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((conflict) => (
                  <tr key={conflict.id}>
                    <td data-label="對象">{conflict.target}</td>
                    <td data-label="先後控制">
                      <Command command={conflict.first} />
                      <Command command={conflict.second} />
                    </td>
                    <td data-label="原因與結果">{conflictReason(conflict)}</td>
                  </tr>
                ))}
                {shown.length === 0 && (
                  <tr>
                    <td colSpan={3}>目前條件下沒有控制衝突。</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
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

function Command({ command }: { command: ConflictCommand }) {
  return (
    <div className="operation-log__command">
      <time dateTime={command.at}>{timeText(command.at)}</time>
      <span className="operation-log__source" data-source={command.source}>
        {sourceNames[command.source]}
      </span>
      <span>{command.name}</span>
      <strong>{valueOf(command)}</strong>
    </div>
  );
}
