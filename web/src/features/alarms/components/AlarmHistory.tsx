import { useId, useState } from 'react';
import { Link } from 'react-router';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import { ExportButton, exportSheet } from '@/features/record-export';
import {
  ListedCount,
  LoadEarlierButton,
  LoadError,
  LoadingBlock,
  PausedUpdates,
} from '@/shared/ui';
import { DateField } from '@/shared/date-fields';
import { loadAllAlarmHistory } from '../api/alarm-source';
import { useAlarmHistory } from '../hooks/use-alarm-history';
import { alarmColumns } from '../model/alarm-columns';
import type { AlarmHistoryFilter } from '../model/alarm-history';
import { alarmLevels } from '../model/alarm-rows';
import { AlarmLine } from './AlarmLine';
import { FilterSelect } from './FilterSelect';

/** 警報歷史的查詢條件；選了子系統或設備後，下一層只列出其中的項目。 */
function HistoryFilters({
  filter,
  empty,
  onChange,
}: {
  filter: AlarmHistoryFilter;
  /** 目前條件沒有任何警報 */
  empty: boolean;
  onChange: (filter: AlarmHistoryFilter) => void;
}) {
  const id = useId();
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
      <ExportButton
        content="alarm-history"
        empty={empty}
        load={async (context) => [
          exportSheet(
            '警報歷史',
            alarmColumns(
              (pointId) => points.find((point) => point.id === pointId)?.unit,
            ),
            await loadAllAlarmHistory(filter, context),
          ),
        ]}
      />
    </div>
  );
}

/** 警報歷史：依時間、等級、子系統、設備與點位查詢，新的在前。 */
export function AlarmHistory() {
  const [filter, setFilter] = useState<AlarmHistoryFilter>({});
  const { list, alarms, paused, resume } = useAlarmHistory(filter);
  return (
    <section className="panel" data-wide>
      <div className="alarm-section-heading">
        <h2>警報歷史</h2>
        <Link to="/monitoring/alarms/event">查看最新事件</Link>
      </div>
      <HistoryFilters
        filter={filter}
        empty={alarms?.length === 0}
        onChange={setFilter}
      />
      {alarms ? (
        <>
          <ListedCount
            className="alarm-history__count"
            count={alarms.length}
            hasMore={list.hasNextPage}
            noun="警報"
            empty="沒有符合條件的警報。"
          >
            {paused && <PausedUpdates onResume={resume} />}
          </ListedCount>
          <ul className="alarm-lines list-scroll" aria-label="警報紀錄">
            {alarms.map((item) => (
              <AlarmLine key={item.id} item={item} />
            ))}
          </ul>
          <LoadEarlierButton list={list} label="載入更早的警報" />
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
