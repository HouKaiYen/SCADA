import { useState } from 'react';
import { loadCatalog, targetValid } from '@/features/automation/rule-catalog';
import { siteInfo } from '@/features/io/point-shared';
import { nextRun } from './schedule';
import {
  filterOptions,
  filterSchedules,
  type ScheduleFilter,
} from './schedule-filter';
import {
  emptySchedule,
  hasDraft,
  loadSchedules,
  recordScheduleChange,
  saveSchedules,
  type Schedule,
} from './schedule-store';
import {
  entryText,
  scheduleText,
  ScheduleEditor,
  targetLabel,
  type EditMode,
} from './ScheduleEditor';
import '@/features/automation/automation.css';
import './schedules.css';

const timeText = (date?: Date) =>
  date
    ? date.toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

/** 排程頁：清單與編輯。工程人員可改全部；操作人員只能改時間表與啟停。 */
export function Schedules({ mode }: { mode: EditMode }) {
  const [catalog] = useState(loadCatalog);
  const [schedules, setSchedules] = useState(loadSchedules);
  const [selected, setSelected] = useState<string | undefined>(
    () => schedules[0]?.id,
  );
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<ScheduleFilter>({});
  const [site] = useState(siteInfo);
  const options = filterOptions(catalog, schedules);
  const shown = filterSchedules(catalog, schedules, filter);
  const schedule = schedules.find(({ id }) => id === selected);
  const now = new Date();

  function update(next: Schedule[]) {
    setSchedules(next);
    saveSchedules(next);
  }

  function setEnabled(target: Schedule, enabled: boolean) {
    update(
      schedules.map((item) =>
        item.id === target.id ? { ...item, enabled } : item,
      ),
    );
    recordScheduleChange(target.name, enabled ? '啟用' : '停用');
    setNotice(
      `已${enabled ? '啟用' : '停用'}「${target.name}」，已寫入操作紀錄。`,
    );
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
                update([...schedules, next]);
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
        {(options.subsystems.length > 1 || options.floors.length > 1) && (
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
                value={filter.floorId ?? ''}
                onChange={(event) =>
                  setFilter({
                    ...filter,
                    floorId: event.target.value || undefined,
                  })
                }
              >
                <option value="">全部</option>
                {options.floors.map((id) => (
                  <option key={id} value={id}>
                    {site.floorName(id)}
                  </option>
                ))}
              </select>
            </label>
            <small>
              {shown.length} / {schedules.length} 筆
            </small>
          </div>
        )}
        <table className="automation__table">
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
                    !targetValid(catalog, target.pointId, target.arming),
                );
              const next =
                item.published && item.enabled && !allInvalid
                  ? nextRun(item.published, now)
                  : undefined;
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
                        onChange={(event) =>
                          setEnabled(item, event.target.checked)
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
                      .map((target) => targetLabel(catalog, target))
                      .join('、') || '—'}
                  </td>
                  <td>{scheduleText(definition)}</td>
                  <td data-label="下次執行">
                    {next ? (
                      <>
                        {timeText(next.at)}
                        <small>
                          {entryText(catalog, item.published!, next.entry)}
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
                      : hasDraft(item)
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
          key={schedule.id}
          catalog={catalog}
          schedule={schedule}
          mode={mode}
          onSave={(next, change) => {
            update(
              schedules.map((item) => (item.id === next.id ? next : item)),
            );
            if (change) recordScheduleChange(next.name, change);
          }}
          onDelete={() => {
            const next = schedules.filter(({ id }) => id !== schedule.id);
            update(next);
            setSelected(next[0]?.id);
          }}
        />
      )}
    </div>
  );
}
