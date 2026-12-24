import { useId, useState } from 'react';
import { daysText } from '@/features/control-targets';
import {
  dayNames,
  targetValid,
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { ValueInput } from '@/features/control-targets';
import {
  dateKey,
  onlyTimesChanged,
  preview,
  validate,
  type ScheduleDefinition,
  type ScheduleEntry,
  type ScheduleTarget,
} from '../model/schedule';
import type { Schedule } from '../api/schedule-api';
import { toApiDefinition } from '../api/schedule-conversion';

/** full：工程人員可改全部；time：操作人員只能改時間表（星期、時間、日期、假日例外） */
export type EditMode = 'full' | 'time';

export const targetLabel = (
  catalog: ControlTargetCatalog,
  target: ScheduleTarget,
) =>
  `${catalog.point(target.pointId)?.label ?? '已刪除的點位'}${target.arming ? ' 警報開關' : ''}${
    targetValid(catalog, target.pointId, target.arming) ? '' : '（對象無效）'
  }`;

/** 時間列依執行先後排列，隔天的排在後面，例如「18:00、隔天 05:00」。 */
const entryTimes = (definition: ScheduleDefinition) =>
  [...definition.entries]
    .sort(
      (a, b) =>
        Number(a.nextDay ?? false) - Number(b.nextDay ?? false) ||
        a.time.localeCompare(b.time),
    )
    .map(({ time, nextDay }) => (nextDay ? `隔天 ${time}` : time))
    .join('、');

/** 時間表一行摘要，例如「週一至週五 18:00、23:00」。 */
export function scheduleText(definition: ScheduleDefinition) {
  const when =
    definition.mode === 'weekly'
      ? daysText(definition.days)
      : (definition.date ?? '未選日期');
  return `${when} ${entryTimes(definition)}`;
}

/** 一個時間列的動作，例如「公共照明－迴路 1 開關：開」。 */
export const entryText = (
  catalog: ControlTargetCatalog,
  definition: ScheduleDefinition,
  entry: ScheduleEntry,
) =>
  definition.targets
    .flatMap((target, index) => {
      const value = entry.values[index] ?? null;
      if (value === null) return [];
      return [
        `${targetLabel(catalog, target)}：${valueText(catalog, target.pointId, value, target.arming)}`,
      ];
    })
    .join('、');

const weekdayText = (date: Date) =>
  `${date.getMonth() + 1}/${date.getDate()}（${dayNames[date.getDay()]}）${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

function RemoveButton({
  label,
  onClick,
  disabled,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="rule-remove"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      ✕
    </button>
  );
}

export type SaveRequest = {
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly draft: ScheduleDefinition;
  /** 草稿需要先儲存 */
  readonly unsaved: boolean;
  readonly publish: boolean;
  /** 發布時寫入操作紀錄的說明 */
  readonly change: string;
};

/** 排程編輯：控制對象、時間表、假日例外、7 天預覽、發布。操作人員只能改時間表。 */
export function ScheduleEditor({
  catalog,
  schedule,
  mode,
  rights,
  busy,
  error,
  onEdit,
  onSave,
  onDelete,
}: {
  catalog: ControlTargetCatalog;
  schedule: Schedule;
  mode: EditMode;
  /** 依角色授權可否修改時間表、發布 */
  rights: { readonly editTime: boolean; readonly publish: boolean };
  busy: boolean;
  /** 伺服器拒絕的原因 */
  error?: string;
  onEdit: () => void;
  /** 成功時回傳伺服器上的最新排程 */
  onSave: (request: SaveRequest) => Promise<Schedule | undefined>;
  onDelete: (revision: number) => void;
}) {
  const id = useId();
  const full = mode === 'full';
  const editable = rights.editTime;
  // 編輯所依據的版本：儲存時帶回它的修訂號，他人改過內容就會被伺服器拒絕
  const [base, setBase] = useState(schedule);
  const [name, setName] = useState(schedule.name);
  const [draft, setDraft] = useState(schedule.draft);
  const [holiday, setHoliday] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [saved, setSaved] = useState('');
  const contentOf = (title: string, definition: ScheduleDefinition) =>
    JSON.stringify(toApiDefinition(title, definition));
  const edited = contentOf(name, draft);
  const dirty = edited !== contentOf(base.name, base.draft);
  if (schedule !== base && schedule.revision !== base.revision) {
    const server = contentOf(schedule.name, schedule.draft);
    if (!dirty || server === edited) {
      setBase(schedule);
      setName(schedule.name);
      setDraft(schedule.draft);
    } else if (server === contentOf(base.name, base.draft)) {
      // 只有啟停或發布狀態改變，保留尚未儲存的修改
      setBase(schedule);
    }
  }
  const unsaved = dirty || base.revision === 0;
  const now = new Date();
  const problems = validate(
    draft,
    now,
    (target) => targetValid(catalog, target.pointId, target.arming),
    (target) =>
      (catalog.point(target.pointId)?.label ?? '已刪除的點位') +
      (target.arming ? ' 警報開關' : ''),
  );
  const runs = preview(draft, now);

  const touch = () => {
    setSaved('');
    onEdit();
  };
  const change = (next: ScheduleDefinition) => {
    setDraft(next);
    touch();
  };
  const setEntry = (index: number, next: ScheduleEntry | undefined) =>
    change({
      ...draft,
      entries: next
        ? draft.entries.map((entry, i) => (i === index ? next : entry))
        : draft.entries.filter((_, i) => i !== index),
    });
  const targetOf = (pointId: string, arming: boolean): ScheduleTarget => ({
    pointId,
    arming,
    ...(!arming && catalog.point(pointId)?.pulse && { pulse: true }),
  });
  /** 改動作時依目前的控制設定決定是否為按鈕送出 */
  function setValue(row: number, column: number, next: number | null) {
    const { pointId, arming } = draft.targets[column];
    change({
      ...draft,
      targets: catalog.point(pointId)
        ? draft.targets.map((target, i) =>
            i === column ? targetOf(pointId, arming) : target,
          )
        : draft.targets,
      entries: draft.entries.map((entry, index) =>
        index === row
          ? {
              ...entry,
              values: draft.targets.map((_, i) =>
                i === column ? next : (entry.values[i] ?? null),
              ),
            }
          : entry,
      ),
    });
  }

  const targets = catalog.points.flatMap((point) => [
    ...(point.writable
      ? [{ key: JSON.stringify([point.id, false]), label: point.label }]
      : []),
    ...(point.arming
      ? [
          {
            key: JSON.stringify([point.id, true]),
            label: `${point.label} 警報開關`,
          },
        ]
      : []),
  ]);

  async function save(publish: boolean) {
    // 操作人員只能改時間表；防止繞過畫面改到動作
    if (
      publish &&
      !full &&
      schedule.published &&
      !onlyTimesChanged(schedule.published, draft)
    ) {
      setSaved('只能修改時間表，控制對象與動作不可變更。');
      return;
    }
    const before = schedule.published ? scheduleText(schedule.published) : '';
    const after = scheduleText(draft);
    setSaved('');
    const result = await onSave({
      id: schedule.id,
      revision: base.revision,
      name,
      draft,
      unsaved,
      publish,
      change:
        before && before !== after
          ? `時間表 ${before} 改為 ${after} 並發布`
          : '發布',
    });
    if (!result) return;
    setBase(result);
    setName(result.name);
    setDraft(result.draft);
    setSaved(publish ? '已發布。' : '已儲存草稿。');
  }

  return (
    <section
      className="panel rule-editor schedule-editor"
      aria-label={`排程：${name}`}
    >
      <div className="rule-editor__head">
        <span className="rule-field rule-editor__name">
          <label htmlFor={`${id}-name`}>排程名稱</label>
          <input
            id={`${id}-name`}
            value={name}
            readOnly={!full || !editable}
            onChange={(event) => {
              setName(event.target.value);
              touch();
            }}
          />
        </span>
        <div className="segmented" role="group" aria-label="方式">
          {(['weekly', 'once'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={draft.mode === value}
              disabled={!full}
              onClick={() =>
                change({
                  ...draft,
                  mode: value,
                  date:
                    value === 'once'
                      ? (draft.date ?? dateKey(now))
                      : draft.date,
                })
              }
            >
              {value === 'weekly' ? '每週' : '單次'}
            </button>
          ))}
        </div>
        {!full && (
          <small className="hint">
            {editable
              ? '可調整時間、星期與假日；控制對象與動作由工程人員設定。'
              : '只有查看權限，不能修改。'}
          </small>
        )}
      </div>

      <div className="schedule-editor__when">
        {draft.mode === 'weekly' ? (
          <fieldset className="rule-days" disabled={!editable}>
            <legend>星期</legend>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <label key={day}>
                <input
                  type="checkbox"
                  checked={draft.days.includes(day)}
                  onChange={(event) =>
                    change({
                      ...draft,
                      days: event.target.checked
                        ? [...draft.days, day]
                        : draft.days.filter((item) => item !== day),
                    })
                  }
                />
                {dayNames[day]}
              </label>
            ))}
          </fieldset>
        ) : (
          <span className="rule-field">
            <label htmlFor={`${id}-date`}>日期</label>
            <input
              id={`${id}-date`}
              type="date"
              readOnly={!editable}
              value={draft.date ?? ''}
              onChange={(event) =>
                change({ ...draft, date: event.target.value })
              }
            />
          </span>
        )}
      </div>

      <table className="schedule-editor__table">
        <thead>
          <tr>
            <th scope="col">時間</th>
            {draft.targets.map((target, index) => (
              <th scope="col" key={`${target.pointId}-${target.arming}`}>
                <span>{targetLabel(catalog, target)}</span>
                {full && (
                  <RemoveButton
                    label={`移除控制對象 ${targetLabel(catalog, target)}`}
                    onClick={() =>
                      change({
                        ...draft,
                        targets: draft.targets.filter((_, i) => i !== index),
                        entries: draft.entries.map((entry) => ({
                          ...entry,
                          values: entry.values.filter((_, i) => i !== index),
                        })),
                      })
                    }
                  />
                )}
              </th>
            ))}
            {full && <th aria-label="移除" />}
          </tr>
        </thead>
        <tbody>
          {draft.entries.map((entry, index) => {
            const problem = problems.find((item) => item.entry === index);
            return (
              <tr key={index} data-problem={problem ? true : undefined}>
                <td>
                  <input
                    type="time"
                    aria-label={`第 ${index + 1} 列時間`}
                    value={entry.time}
                    readOnly={!editable}
                    onChange={(event) =>
                      setEntry(index, { ...entry, time: event.target.value })
                    }
                  />
                  <label
                    className="schedule-editor__next-day"
                    title="在所勾星期的下一天執行，例如 18:00 開燈、隔天 05:00 關燈"
                  >
                    <input
                      type="checkbox"
                      checked={entry.nextDay ?? false}
                      disabled={!editable}
                      onChange={(event) =>
                        setEntry(index, {
                          ...entry,
                          nextDay: event.target.checked || undefined,
                        })
                      }
                    />
                    隔天
                  </label>
                  {problem && (
                    <small className="schedule-editor__problem">
                      {problem.text}
                    </small>
                  )}
                </td>
                {draft.targets.map((target, column) => {
                  const value = entry.values[column] ?? null;
                  return (
                    <td key={column}>
                      {full ? (
                        <ValueInput
                          catalog={catalog}
                          pointId={target.pointId}
                          arming={target.arming}
                          allowNone
                          label={`${entry.time} ${targetLabel(catalog, target)}`}
                          value={value}
                          onChange={(next) => setValue(index, column, next)}
                        />
                      ) : (
                        <span className="schedule-editor__value">
                          {valueText(
                            catalog,
                            target.pointId,
                            value,
                            target.arming,
                          )}
                        </span>
                      )}
                    </td>
                  );
                })}
                {full && (
                  <td>
                    <RemoveButton
                      label={`移除 ${entry.time} 這一列`}
                      onClick={() => setEntry(index, undefined)}
                    />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      {full && (
        <div className="rule-add-row">
          <button
            type="button"
            className="rule-add"
            onClick={() =>
              change({
                ...draft,
                entries: [
                  ...draft.entries,
                  { time: '', values: draft.targets.map(() => null) },
                ],
              })
            }
          >
            ＋時間列
          </button>
          <label className="visually-hidden" htmlFor={`${id}-target`}>
            加入控制對象
          </label>
          <select
            id={`${id}-target`}
            value={newTarget}
            onChange={(event) => setNewTarget(event.target.value)}
          >
            <option value="">選擇控制對象…</option>
            {targets
              .filter(
                ({ key: value }) =>
                  !draft.targets.some(
                    (target) =>
                      JSON.stringify([target.pointId, target.arming]) === value,
                  ),
              )
              .map((target) => (
                <option key={target.key} value={target.key}>
                  {target.label}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="rule-add"
            disabled={!newTarget}
            onClick={() => {
              const [pointId, arming] = JSON.parse(newTarget) as [
                string,
                boolean,
              ];
              change({
                ...draft,
                targets: [...draft.targets, targetOf(pointId, arming)],
                entries: draft.entries.map((entry) => ({
                  ...entry,
                  values: [...entry.values, null],
                })),
              });
              setNewTarget('');
            }}
          >
            ＋控制對象
          </button>
        </div>
      )}

      <div className="schedule-editor__holidays">
        <strong>假日例外</strong>
        {draft.holidays.length === 0 && <span className="hint">無</span>}
        {[...draft.holidays].sort().map((date) => (
          <span key={date} className="schedule-editor__chip">
            {date}
            <RemoveButton
              label={`移除假日 ${date}`}
              disabled={!editable}
              onClick={() =>
                change({
                  ...draft,
                  holidays: draft.holidays.filter((item) => item !== date),
                })
              }
            />
          </span>
        ))}
        <label className="visually-hidden" htmlFor={`${id}-holiday`}>
          新增假日例外日期
        </label>
        <input
          id={`${id}-holiday`}
          type="date"
          disabled={!editable}
          value={holiday}
          onChange={(event) => setHoliday(event.target.value)}
        />
        <button
          type="button"
          className="rule-add"
          disabled={!editable || !holiday || draft.holidays.includes(holiday)}
          onClick={() => {
            change({ ...draft, holidays: [...draft.holidays, holiday] });
            setHoliday('');
          }}
        >
          ＋假日
        </button>
      </div>

      <details className="schedule-editor__preview" open>
        <summary>
          未來 7 天預覽（{runs.filter(({ skipped }) => !skipped).length} 次）
        </summary>
        <ol>
          {runs.map((run, index) => (
            <li key={index} data-skipped={run.skipped ? true : undefined}>
              <time>{weekdayText(run.at)}</time>
              {run.skipped
                ? `${run.skipped}，不執行`
                : entryText(catalog, draft, run.entry) || '—'}
            </li>
          ))}
          {runs.length === 0 && (
            <li className="hint">未來 7 天沒有執行時間。</li>
          )}
        </ol>
      </details>

      {problems.length > 0 && (
        <div className="rule-problems" role="status">
          <strong>發布前需處理 {problems.length} 個問題</strong>
          <ul>
            {problems.slice(0, 6).map((problem, index) => (
              <li key={index}>{problem.text}</li>
            ))}
          </ul>
        </div>
      )}
      {error && (
        <div className="data-feedback data-feedback--error" role="alert">
          {error}
        </div>
      )}
      <div className="rule-editor__actions">
        <button
          type="button"
          disabled={busy || !editable || !unsaved}
          onClick={() => void save(false)}
        >
          儲存草稿
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            busy ||
            !rights.publish ||
            (unsaved && !editable) ||
            problems.length > 0 ||
            !name.trim() ||
            (!unsaved && !schedule.hasDraft)
          }
          onClick={() => void save(true)}
        >
          發布
        </button>
        {full && (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`刪除排程「${schedule.name}」？`))
                onDelete(base.revision);
            }}
          >
            刪除
          </button>
        )}
        <output aria-live="polite">{dirty ? '未儲存' : saved}</output>
      </div>
    </section>
  );
}
