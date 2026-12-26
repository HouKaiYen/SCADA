import { useId } from 'react';
import { TimeField } from '@/shared/date-fields';
import { dayNames } from '../model/control-target';

export function TimeFields({
  days,
  from,
  to,
  onChange,
}: {
  days: readonly number[];
  from: string;
  to: string;
  onChange: (next: {
    days: readonly number[];
    from: string;
    to: string;
  }) => void;
}) {
  const id = useId();
  return (
    <>
      <fieldset className="rule-days">
        <legend>星期</legend>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => (
          <label key={day}>
            <input
              type="checkbox"
              checked={days.includes(day)}
              onChange={(event) =>
                onChange({
                  days: event.target.checked
                    ? [...days, day]
                    : days.filter((item) => item !== day),
                  from,
                  to,
                })
              }
            />
            {dayNames[day]}
          </label>
        ))}
      </fieldset>
      <span className="rule-field rule-field--labeled">
        <label htmlFor={`${id}-from`}>從</label>
        <TimeField
          id={`${id}-from`}
          value={from}
          onChange={(value) => onChange({ days, from: value, to })}
        />
      </span>
      <span className="rule-field rule-field--labeled">
        <label htmlFor={`${id}-to`}>到</label>
        <TimeField
          id={`${id}-to`}
          value={to}
          onChange={(value) => onChange({ days, from, to: value })}
        />
      </span>
      {from > to && <small className="hint">跨午夜：到隔天 {to}</small>}
    </>
  );
}
