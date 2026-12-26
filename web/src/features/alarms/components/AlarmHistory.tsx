import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { sessionQuery } from '@/features/auth';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import { pauseWhenPaged, showLatestPage } from '@/shared/api';
import { LoadError, LoadingBlock, PausedUpdates } from '@/shared/ui';
import { DateField } from '@/shared/date-fields';
import { alarmsKey } from '../api/alarm-queries';
import { historyPageSize, loadAlarmHistory } from '../api/alarm-source';
import {
  alarmExportUrl,
  type AlarmHistoryFilter,
} from '../model/alarm-history';
import { alarmLevels } from '../model/alarm-rows';
import { AlarmLine } from './AlarmLine';

type Choice = { readonly id: string; readonly name: string };

function FilterSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string | undefined;
  choices: readonly Choice[];
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  return (
    <span className="rule-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        <option value="">全部</option>
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.name}
          </option>
        ))}
      </select>
    </span>
  );
}

/** 警報歷史的查詢條件；選了子系統或設備後，下一層只列出其中的項目。 */
function HistoryFilters({
  filter,
  onChange,
}: {
  filter: AlarmHistoryFilter;
  onChange: (filter: AlarmHistoryFilter) => void;
}) {
  const id = useId();
  const { data: session } = useQuery(sessionQuery);
  const { equipment, points } = loadEquipmentData();
  const set = (next: AlarmHistoryFilter) => onChange({ ...filter, ...next });
  const shown = equipment.filter(
    (item) => !filter.subsystem || item.subsystemId === filter.subsystem,
  );
  const date = (key: 'from' | 'to', label: string) => (
    <span className="rule-field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <DateField
        id={`${id}-${key}`}
        clearable
        value={filter[key] ?? ''}
        onChange={(value) => set({ [key]: value || undefined })}
      />
    </span>
  );

  return (
    <div className="filter-bar">
      <FilterSelect
        label="等級"
        value={filter.level}
        choices={alarmLevels.map((level) => ({ id: level, name: level }))}
        onChange={(level) =>
          set({ level: alarmLevels.find((item) => item === level) })
        }
      />
      <FilterSelect
        label="子系統"
        value={filter.subsystem}
        choices={siteInfo().enabledSubsystems}
        onChange={(subsystem) =>
          set({ subsystem, equipmentId: undefined, pointId: undefined })
        }
      />
      {/* 操作人員只有看過的頁面有設備清單；沒有可選的設備時不顯示 */}
      {shown.length > 0 && (
        <FilterSelect
          label="設備"
          value={filter.equipmentId}
          choices={shown}
          onChange={(equipmentId) => set({ equipmentId, pointId: undefined })}
        />
      )}
      {filter.equipmentId && (
        <FilterSelect
          label="點位"
          value={filter.pointId}
          choices={points
            .filter((point) => point.equipmentId === filter.equipmentId)
            .map((point) => ({ id: point.id, name: point.pointName }))}
          onChange={(pointId) => set({ pointId })}
        />
      )}
      {date('from', '從')}
      {date('to', '到')}
      <button type="button" onClick={() => onChange({})}>
        清除條件
      </button>
      {session && !session.viewOnly && !session.visitor && (
        <a
          href={alarmExportUrl(filter)}
          download
          title="以目前條件匯出表格檔，最多一萬筆"
        >
          匯出
        </a>
      )}
    </div>
  );
}

/** 警報歷史：依時間、等級、子系統、設備與點位查詢，新的在前。 */
export function AlarmHistory() {
  const [filter, setFilter] = useState<AlarmHistoryFilter>({});
  const client = useQueryClient();
  const queryKey = [...alarmsKey, 'history', filter];
  const list = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => loadAlarmHistory(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (page, pages) =>
      page.length < historyPageSize
        ? undefined
        : pages.length * historyPageSize,
    placeholderData: keepPreviousData,
    ...pauseWhenPaged(),
  });
  // 翻頁以筆數計算位置，期間有新警報時下一頁開頭會與前一頁重疊
  const alarms = list.data && [
    ...new Map(list.data.pages.flat().map((item) => [item.id, item])).values(),
  ];
  const paused = (list.data?.pages.length ?? 0) > 1;

  return (
    <section className="panel" data-wide>
      <div className="alarm-section-heading">
        <h2>警報歷史</h2>
        <Link to="/monitoring/alarms/event">查看最新事件</Link>
      </div>
      <HistoryFilters filter={filter} onChange={setFilter} />
      {alarms ? (
        <>
          <p className="alarm-history__count" aria-live="polite">
            {alarms.length === 0
              ? '沒有符合條件的警報。'
              : list.hasNextPage
                ? `已列出 ${alarms.length} 筆，還有更早的警報`
                : `共 ${alarms.length} 筆`}
            {paused && (
              <PausedUpdates
                onResume={() => void showLatestPage(client, queryKey)}
              />
            )}
          </p>
          <ul className="alarm-lines list-scroll" aria-label="警報紀錄">
            {alarms.map((item) => (
              <AlarmLine key={item.id} item={item} />
            ))}
          </ul>
          {list.hasNextPage && (
            <button
              type="button"
              disabled={list.isFetchingNextPage}
              onClick={() => void list.fetchNextPage()}
            >
              載入更早的警報
            </button>
          )}
        </>
      ) : list.isError ? (
        <LoadError
          what="警報歷史"
          error={list.error}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <LoadingBlock what="警報歷史" minHeight={200} />
      )}
    </section>
  );
}
