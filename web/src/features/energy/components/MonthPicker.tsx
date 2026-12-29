import { MonthGrid } from '@/shared/date-fields';
import { currentMonth, shiftMonth } from '../model/range-comparison';

/** 選擇試算的月份；month 未給為本月至今。 */
export function MonthPicker({
  month,
  onChange,
}: {
  month: string | undefined;
  onChange: (month: string | undefined) => void;
}) {
  const thisMonth = currentMonth();
  const value = month ?? thisMonth;
  const select = (next: string) =>
    onChange(next === thisMonth ? undefined : next);

  return (
    <section aria-label="月份">
      <MonthGrid
        value={value}
        min="2000-01"
        max={thisMonth}
        onChange={select}
      />
      <div className="analysis-split__steps">
        <button type="button" onClick={() => select(shiftMonth(value, -1))}>
          上個月
        </button>
        <button
          type="button"
          disabled={value === thisMonth}
          onClick={() => select(shiftMonth(value, 1))}
        >
          下個月
        </button>
        <button
          type="button"
          disabled={value === thisMonth}
          onClick={() => select(thisMonth)}
        >
          回到本月
        </button>
      </div>
    </section>
  );
}
