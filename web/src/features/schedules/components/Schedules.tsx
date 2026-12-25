import { useState } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { grantsQuery, sessionQuery } from '@/features/auth';
import {
  loadEquipmentData,
  pageScreensQuery,
  siteInfo,
  useServerEquipment,
} from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { schedulesQuery, type Schedule } from '../api/schedule-api';
import { useScheduleWrites } from '../hooks/use-schedule-writes';
import { emptySchedule } from '../model/new-schedule';
import { buttonsQuery, groupsQuery } from '@/features/virtual-buttons';
import { scheduleCatalog } from '../model/schedule-catalog';
import {
  filterOptions,
  filterSchedules,
  type ScheduleFilter,
} from '../model/schedule-filter';
import { scheduleRights } from '../model/schedule-rights';
import { ScheduleEditor, type EditMode } from './ScheduleEditor';
import { ScheduleFilters } from './ScheduleFilters';
import { ScheduleTable } from './ScheduleTable';
import './schedules.css';

/** 排程頁：清單與編輯。工程人員可改全部；操作人員只能改時間表與啟停。 */
export function Schedules({ mode }: { mode: EditMode }) {
  const list = useQuery({ ...schedulesQuery, refetchInterval: 30_000 });
  const session = useQuery(sessionQuery).data;
  const fromServer = useServerEquipment(session);
  const grants = useQuery(grantsQuery).data;
  // 可選為排程對象；讀到後重新整理控制目錄。訪客不能讀取，名稱由排程清單提供
  const signedIn = !!session && !session.visitor;
  useQuery({ ...buttonsQuery, enabled: signedIn });
  useQuery({ ...groupsQuery, enabled: signedIn });
  // 操作員沒有完整的設備清單：依排程對象所在頁面讀取畫面快照，取得點位與狀態文字
  const places = new Map(
    (session && fromServer ? (list.data ?? []) : [])
      .flatMap(({ targets }) => targets)
      .filter(({ subsystemId, pageId }) => subsystemId && pageId)
      .map((target) => [`${target.subsystemId}|${target.pageId}`, target]),
  );
  useQueries({
    queries: [...places.values()].map(({ subsystemId, pageId }) =>
      pageScreensQuery(subsystemId, [pageId], true),
    ),
  });
  const [selected, setSelected] = useState<string>();
  const {
    pending,
    add,
    notice,
    failure,
    clearFailure,
    reloads,
    busy,
    setEnabled,
    save,
    remove,
  } = useScheduleWrites(() => setSelected(undefined));
  const [filter, setFilter] = useState<ScheduleFilter>({});
  const [site] = useState(siteInfo);
  if (!list.data)
    return list.isError ? (
      <LoadError
        what="排程"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    ) : (
      <LoadingBlock what="排程" minHeight={200} />
    );

  const stored = list.data;
  const schedules = [
    ...stored,
    ...pending.filter(({ id }) => !stored.some((item) => item.id === id)),
  ];
  const data = loadEquipmentData();
  const views = stored.flatMap(({ targets }) => targets);
  const catalog = scheduleCatalog(data, views);
  const options = filterOptions(catalog, schedules);
  const shown = filterSchedules(catalog, schedules, filter);
  const schedule = schedules.find(({ id }) => id === selected) ?? schedules[0];
  // 固定目前開啟的排程：清單依名稱排序，改名或他人新增時不可換掉編輯中的排程
  if (schedule && schedule.id !== selected) setSelected(schedule.id);

  const rightsOf = (item: Schedule) =>
    scheduleRights(
      grants,
      [...item.draft.targets, ...(item.published?.targets ?? [])].map(
        ({ pointId }) => ({
          subsystemId: catalog.point(pointId)?.subsystemId,
          equipmentId: data.points.find(({ id }) => id === pointId)
            ?.equipmentId,
        }),
      ),
    );
  return (
    <div className="automation">
      <section className="panel">
        <div className="automation__head">
          <h2>排程</h2>
          {mode === 'full' && (
            <button
              type="button"
              className="primary"
              onClick={() => {
                const next = emptySchedule(`新排程 ${schedules.length + 1}`);
                add(next);
                setSelected(next.id);
              }}
            >
              ＋ 新增排程
            </button>
          )}
        </div>
        <p className="hint">
          依星期與時間自動控制設備。
          {mode === 'time'
            ? '可調整時間、星期與假日例外；控制對象與動作由工程人員設定。'
            : ''}
          <output aria-live="polite">{notice}</output>
        </p>
        {failure && failure.id !== schedule?.id && (
          <div className="data-feedback data-feedback--error" role="alert">
            {failure.text}
          </div>
        )}
        {schedules.length === 0 && (
          <p className="schedule-list__empty">
            目前沒有排程。
            {mode === 'full' && '按「＋ 新增排程」建立第一筆。'}
          </p>
        )}
        {(options.subsystems.length > 1 || options.pages.length > 1) && (
          <ScheduleFilters
            site={site}
            options={options}
            filter={filter}
            onChange={setFilter}
            shownCount={shown.length}
            totalCount={schedules.length}
          />
        )}
        <ScheduleTable
          catalog={catalog}
          items={shown}
          hidden={schedules.length === 0}
          selected={selected}
          busy={busy}
          rightsOf={rightsOf}
          onSelect={setSelected}
          onEnabledChange={(item, enabled) => void setEnabled(item, enabled)}
        />
      </section>
      {schedule && (
        <ScheduleEditor
          key={`${schedule.id}:${reloads}`}
          catalog={catalog}
          schedule={schedule}
          mode={mode}
          rights={rightsOf(schedule)}
          busy={busy}
          error={failure?.id === schedule.id ? failure.text : undefined}
          onEdit={clearFailure}
          onSave={save}
          onDelete={(revision) => void remove(schedule, revision)}
        />
      )}
    </div>
  );
}
