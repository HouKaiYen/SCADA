import { useId } from 'react';
import {
  targetValid,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import type { Schedule } from '../api/schedule-api';
import { useScheduleDraft } from '../hooks/use-schedule-draft';
import {
  dateKey,
  onlyTimesChanged,
  validate,
  type ScheduleDefinition,
} from '../model/schedule';
import { ScheduleAddRow } from './ScheduleAddRow';
import { ScheduleEntryTable } from './ScheduleEntryTable';
import { ScheduleHolidays } from './ScheduleHolidays';
import { SchedulePreview } from './SchedulePreview';
import { ScheduleWhen } from './ScheduleWhen';

/** full：工程人員可改全部；time：操作人員只能改時間表（星期、時間、日期、假日例外） */
export type EditMode = 'full' | 'time';

export type SaveRequest = {
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly draft: ScheduleDefinition;
  /** 草稿需要先儲存 */
  readonly unsaved: boolean;
  readonly publish: boolean;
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
  const {
    revision,
    name,
    draft,
    dirty,
    unsaved,
    saved,
    setSaved,
    rename,
    change,
    reset,
  } = useScheduleDraft(schedule, onEdit);
  const now = new Date();
  const problems = validate(
    draft,
    now,
    (target) => targetValid(catalog, target.pointId, target.arming),
    (target) =>
      (catalog.point(target.pointId)?.label ?? '已刪除的點位') +
      (target.arming ? ' 警報開關' : ''),
  );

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
    setSaved('');
    const result = await onSave({
      id: schedule.id,
      revision,
      name,
      draft,
      unsaved,
      publish,
    });
    if (!result) return;
    reset(result);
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
            onChange={(event) => rename(event.target.value)}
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

      <ScheduleWhen
        idPrefix={id}
        draft={draft}
        editable={editable}
        onChange={change}
      />
      <ScheduleEntryTable
        catalog={catalog}
        draft={draft}
        problems={problems}
        full={full}
        editable={editable}
        onChange={change}
      />
      {full && (
        <ScheduleAddRow
          idPrefix={id}
          catalog={catalog}
          draft={draft}
          onChange={change}
        />
      )}
      <ScheduleHolidays
        idPrefix={id}
        draft={draft}
        editable={editable}
        onChange={change}
      />
      <SchedulePreview catalog={catalog} draft={draft} now={now} />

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
                onDelete(revision);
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
