import { useId } from 'react';
import { SegmentedTabs } from '@/shared/ui';
import { dateKey, periodRange, shiftPeriod, type Period } from '@/shared/lib';
import { DateField } from './DateField';
import { MonthField } from './MonthField';

const periods: readonly Period[] = ['day', 'month', 'year'];

/** 選日、月、年與日期，可前後切換；不能選到未來的期間。 */
export function PeriodNav({
  names,
  period,
  date,
  onChange,
  now = new Date(),
}: {
  names: Record<Period, string>;
  period: Period;
  date: string;
  onChange: (next: { period: Period; date: string }) => void;
  now?: Date;
}) {
  const id = useId();
  const today = dateKey(now);
  const year = now.getFullYear();
  const choose = (next: string) =>
    next && onChange({ period, date: next > today ? today : next });
  const atLatest = periodRange(period, date).to > now.getTime();

  return (
    <>
      <SegmentedTabs
        label="期間"
        options={periods.map((value) => ({ value, label: names[value] }))}
        value={period}
        onChange={(value) => onChange({ period: value, date })}
      />
      <span className="rule-field">
        <label htmlFor={id}>日期</label>
        {period === 'day' && (
          <DateField id={id} value={date} max={today} onChange={choose} />
        )}
        {period === 'month' && (
          <MonthField
            id={id}
            value={date.slice(0, 7)}
            max={today.slice(0, 7)}
            onChange={(month) => choose(month && `${month}-01`)}
          />
        )}
        {period === 'year' && (
          <select
            id={id}
            value={date.slice(0, 4)}
            onChange={(event) => choose(`${event.target.value}-01-01`)}
          >
            {Array.from({ length: 5 }, (_, index) => year - index).map(
              (item) => (
                <option key={item} value={item}>
                  {item} 年
                </option>
              ),
            )}
          </select>
        )}
      </span>
      <span className="period-steps">
        <button
          type="button"
          onClick={() => choose(shiftPeriod(period, date, -1))}
        >
          上一期
        </button>
        <button
          type="button"
          disabled={atLatest}
          onClick={() => choose(shiftPeriod(period, date, 1))}
        >
          下一期
        </button>
        <button type="button" onClick={() => choose(today)}>
          目前
        </button>
      </span>
    </>
  );
}
