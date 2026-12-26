import { MonthField } from '@/shared/date-fields';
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

  function select(next: string) {
    onChange(next === thisMonth ? undefined : next);
  }

  return (
    <div className="panel analysis__row">
      <label>
        月份
        <MonthField
          value={value}
          min="2000-01"
          max={thisMonth}
          onChange={(next) => {
            if (next >= '2000-01' && next <= thisMonth) select(next);
          }}
        />
      </label>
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
  );
}
