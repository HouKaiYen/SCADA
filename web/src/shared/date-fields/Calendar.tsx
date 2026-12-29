import { useState } from 'react';
import { DayPicker } from 'react-day-picker';
import { zhTW } from 'react-day-picker/locale';
import { MonthGrid } from './MonthGrid';
import { StepHeader } from './StepHeader';
import { toDate, toDay, within } from './date-text';

/** 月曆：點標題的年月可直接換月份。 */
export function Calendar({
  value,
  min,
  max,
  clearable,
  onChoose,
}: {
  value: string;
  min?: string;
  max?: string;
  clearable: boolean;
  onChoose: (day: string) => void;
}) {
  const today = toDay(new Date());
  const start = value || (max && today > max ? max : today);
  const [month, setMonth] = useState(start.slice(0, 7));
  const [choosingMonth, setChoosingMonth] = useState(false);
  const step = (by: number) => {
    const date = toDate(month);
    date.setMonth(date.getMonth() + by);
    return toDay(date).slice(0, 7);
  };
  const [monthMin, monthMax] = [min?.slice(0, 7), max?.slice(0, 7)];
  if (choosingMonth)
    return (
      <MonthGrid
        value={month}
        min={monthMin}
        max={monthMax}
        onChange={(next) => {
          setMonth(next);
          setChoosingMonth(false);
        }}
      />
    );
  return (
    <>
      <StepHeader
        unit="個月"
        previous={within(step(-1), monthMin)}
        next={within(step(1), undefined, monthMax)}
        onStep={(by) => setMonth(step(by))}
      >
        <button
          type="button"
          className="date-popup__title"
          title="選擇月份"
          onClick={() => setChoosingMonth(true)}
        >
          {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
        </button>
      </StepHeader>
      <DayPicker
        mode="single"
        required
        hideNavigation
        fixedWeeks
        showOutsideDays
        locale={zhTW}
        weekStartsOn={0}
        month={toDate(month)}
        onMonthChange={(next) => setMonth(toDay(next).slice(0, 7))}
        selected={value ? toDate(value) : undefined}
        onSelect={(day) => onChoose(toDay(day))}
        disabled={(day) => !within(toDay(day), min, max)}
      />
      <div className="date-popup__footer">
        {clearable && (
          <button type="button" disabled={!value} onClick={() => onChoose('')}>
            清除
          </button>
        )}
        <button
          type="button"
          disabled={!within(today, min, max)}
          onClick={() => onChoose(today)}
        >
          今天
        </button>
      </div>
    </>
  );
}
