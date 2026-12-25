import { type ControlTargetCatalog } from '@/features/control-targets';
import { preview, type ScheduleDefinition } from '../model/schedule';
import { entryText, weekdayText } from '../model/schedule-text';

/** 未來 7 天的執行預覽。 */
export function SchedulePreview({
  catalog,
  draft,
  now,
}: {
  catalog: ControlTargetCatalog;
  draft: ScheduleDefinition;
  now: Date;
}) {
  const runs = preview(draft, now);
  return (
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
        {runs.length === 0 && <li className="hint">未來 7 天沒有執行時間。</li>}
      </ol>
    </details>
  );
}
