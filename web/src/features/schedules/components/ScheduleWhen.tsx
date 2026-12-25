import { dayNames } from '@/features/control-targets';
import type { ScheduleDefinition } from '../model/schedule';

/** 每週勾選星期，或單次指定日期。 */
export function ScheduleWhen({
  idPrefix,
  draft,
  editable,
  onChange,
}: {
  idPrefix: string;
  draft: ScheduleDefinition;
  editable: boolean;
  onChange: (next: ScheduleDefinition) => void;
}) {
  return (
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
                  onChange({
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
          <label htmlFor={`${idPrefix}-date`}>日期</label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            readOnly={!editable}
            value={draft.date ?? ''}
            onChange={(event) =>
              onChange({ ...draft, date: event.target.value })
            }
          />
        </span>
      )}
    </div>
  );
}
