import { useState } from 'react';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { grantsQuery, sessionQuery } from '@/features/auth';
import { targetValid, valueText } from '@/features/control-targets';
import {
  loadEquipmentData,
  pageScreensQuery,
  siteInfo,
  useServerEquipment,
} from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  deleteSchedule,
  isStale,
  publishSchedule,
  saveDraft,
  scheduleFailure,
  schedulesQuery,
  setScheduleEnabled,
  type Schedule,
} from '../api/schedule-api';
import { emptySchedule } from '../model/new-schedule';
import type { ScheduleTarget } from '../model/schedule';
import { buttonsQuery, groupsQuery } from '@/features/virtual-buttons';
import { scheduleCatalog } from '../model/schedule-catalog';
import {
  filterOptions,
  filterSchedules,
  type ScheduleFilter,
} from '../model/schedule-filter';
import { scheduleRights } from '../model/schedule-rights';
import { scheduleText, targetLabel } from '../model/schedule-text';
import {
  ScheduleEditor,
  type EditMode,
  type SaveRequest,
} from './ScheduleEditor';
import './schedules.css';

const timeText = (date: Date) =>
  date.toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** 排程頁：清單與編輯。工程人員可改全部；操作人員只能改時間表與啟停。 */
export function Schedules({ mode }: { mode: EditMode }) {
  const client = useQueryClient();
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
  const [pending, setPending] = useState<readonly Schedule[]>([]);
  const [selected, setSelected] = useState<string>();
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<{ id: string; text: string }>();
  // 他人改過的排程重新讀取後，編輯畫面整個換成伺服器的內容
  const [reloads, setReloads] = useState(0);
  const [filter, setFilter] = useState<ScheduleFilter>({});
  const [site] = useState(siteInfo);
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      Promise.all(
        [schedulesQuery.queryKey, ['control-targets']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });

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
  const serverInvalid = (item: Schedule, target: ScheduleTarget) =>
    item.targets.some(
      (view) =>
        view.pointId === target.pointId &&
        view.arming === target.arming &&
        !view.valid,
    );
  const listLabel = (item: Schedule, target: ScheduleTarget) =>
    targetLabel(catalog, target) +
    (serverInvalid(item, target) &&
    targetValid(catalog, target.pointId, target.arming)
      ? '（對象無效）'
      : '');

  /** 送出寫入；失敗時回傳 false 並在該排程旁顯示原因 */
  async function send(id: string, action: () => Promise<unknown>) {
    setFailure(undefined);
    setNotice('');
    try {
      await write.mutateAsync(action);
      return true;
    } catch (error) {
      setFailure({ id, text: scheduleFailure(error) });
      if (isStale(error)) {
        setPending((items) => items.filter((item) => item.id !== id));
        setReloads((count) => count + 1);
      }
      return false;
    } finally {
      // 已存到伺服器的新排程改由清單提供
      const saved = client.getQueryData(schedulesQuery.queryKey) ?? [];
      setPending((items) =>
        items.filter(({ id }) => !saved.some((item) => item.id === id)),
      );
    }
  }

  async function setEnabled(target: Schedule, enabled: boolean) {
    const done = await send(target.id, () =>
      setScheduleEnabled(target.id, target.revision, enabled),
    );
    if (!done) return;
    setNotice(`已${enabled ? '啟用' : '停用'}「${target.name}」。`);
  }

  async function save(request: SaveRequest) {
    const { id, name, draft, publish } = request;
    const done = await send(id, async () => {
      const revision = request.unsaved
        ? await saveDraft(id, request.revision, name, draft)
        : request.revision;
      if (publish) await publishSchedule(id, revision);
    });
    if (!done) return undefined;
    return client
      .getQueryData(schedulesQuery.queryKey)
      ?.find((item) => item.id === id);
  }

  async function remove(target: Schedule, revision: number) {
    if (revision > 0) {
      const done = await send(target.id, () =>
        deleteSchedule(target.id, revision),
      );
      if (!done) return;
    }
    setPending((items) => items.filter((item) => item.id !== target.id));
    setSelected(undefined);
  }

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
                setPending((items) => [...items, next]);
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
          <div className="schedule-list__filters">
            <label>
              子系統
              <select
                value={filter.subsystemId ?? ''}
                onChange={(event) =>
                  setFilter({
                    ...filter,
                    subsystemId: event.target.value || undefined,
                  })
                }
              >
                <option value="">全部</option>
                {options.subsystems.map((id) => (
                  <option key={id} value={id}>
                    {site.subsystemName(id)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              頁面
              <select
                value={filter.pageId ?? ''}
                onChange={(event) =>
                  setFilter({
                    ...filter,
                    pageId: event.target.value || undefined,
                  })
                }
              >
                <option value="">全部</option>
                {options.pages.map((id) => (
                  <option key={id} value={id}>
                    {site.pageName(id)}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {shown.length} / {schedules.length} 筆
            </small>
          </div>
        )}
        <table className="automation__table" hidden={schedules.length === 0}>
          <thead>
            <tr>
              <th scope="col">啟用</th>
              <th scope="col">名稱</th>
              <th scope="col">控制對象</th>
              <th scope="col">時間表</th>
              <th scope="col">下次執行</th>
              <th scope="col">發布</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((item) => {
              const definition = item.published ?? item.draft;
              // 對象全部無效時不會執行
              const allInvalid =
                definition.targets.length > 0 &&
                definition.targets.every(
                  (target) =>
                    !targetValid(catalog, target.pointId, target.arming) ||
                    serverInvalid(item, target),
                );
              const next = item.next;
              return (
                <tr
                  key={item.id}
                  data-selected={item.id === selected || undefined}
                >
                  <td>
                    {item.published ? (
                      <input
                        type="checkbox"
                        role="switch"
                        aria-label={`啟用「${item.name}」`}
                        checked={item.enabled}
                        disabled={write.isPending || !rightsOf(item).publish}
                        onChange={(event) =>
                          void setEnabled(item, event.target.checked)
                        }
                      />
                    ) : (
                      <small title="發布後才能啟用">—</small>
                    )}
                  </td>
                  <th scope="row">
                    <button
                      type="button"
                      className="link-button"
                      aria-pressed={item.id === selected}
                      onClick={() => setSelected(item.id)}
                    >
                      {item.name}
                    </button>
                  </th>
                  <td>
                    {definition.targets
                      .map((target) => listLabel(item, target))
                      .join('、') || '—'}
                  </td>
                  <td>{scheduleText(definition)}</td>
                  <td data-label="下次執行">
                    {next ? (
                      <>
                        {timeText(new Date(next.at))}
                        <small>
                          {next.actions
                            .map(
                              ({ pointId, arming, value }) =>
                                `${targetLabel(catalog, { pointId, arming })}：${valueText(catalog, pointId, value, arming)}`,
                            )
                            .join('、')}
                        </small>
                      </>
                    ) : item.published && !item.enabled ? (
                      '停用'
                    ) : allInvalid ? (
                      <span className="schedule-list__invalid">
                        對象無效，不執行
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="發布">
                    {!item.published
                      ? '草稿'
                      : item.hasDraft
                        ? '已發布・有未發布的草稿'
                        : '已發布'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      {schedule && (
        <ScheduleEditor
          key={`${schedule.id}:${reloads}`}
          catalog={catalog}
          schedule={schedule}
          mode={mode}
          rights={rightsOf(schedule)}
          busy={write.isPending}
          error={failure?.id === schedule.id ? failure.text : undefined}
          onEdit={() => setFailure(undefined)}
          onSave={save}
          onDelete={(revision) => void remove(schedule, revision)}
        />
      )}
    </div>
  );
}
