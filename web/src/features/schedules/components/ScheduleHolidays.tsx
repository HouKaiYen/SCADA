import { useState } from 'react';
import { RemoveButton } from '@/shared/ui';
import { DateField } from '@/shared/date-fields';
import type { ScheduleDefinition } from '../model/schedule';

/** 假日例外日期。 */
export function ScheduleHolidays({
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
  const [holiday, setHoliday] = useState('');
  return (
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
              onChange({
                ...draft,
                holidays: draft.holidays.filter((item) => item !== date),
              })
            }
          />
        </span>
      ))}
      <label className="visually-hidden" htmlFor={`${idPrefix}-holiday`}>
        新增假日例外日期
      </label>
      <DateField
        id={`${idPrefix}-holiday`}
        clearable
        disabled={!editable}
        value={holiday}
        onChange={setHoliday}
      />
      <button
        type="button"
        className="rule-add"
        disabled={!editable || !holiday || draft.holidays.includes(holiday)}
        onClick={() => {
          onChange({ ...draft, holidays: [...draft.holidays, holiday] });
          setHoliday('');
        }}
      >
        ＋假日
      </button>
    </div>
  );
}
