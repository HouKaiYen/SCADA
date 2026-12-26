import { useState } from 'react';
import { currentMonth, shiftMonth } from '../model/range-comparison';

/** 選擇試算的月份；month 未給為本月至今。 */
export function MonthPicker({
  month,
  onChange,
}: {
  month: string | undefined;
  onChange: (month: string | undefined) => void;
}) {
  // 逐字輸入年份時的暫時內容，離開欄位後還原成目前的月份
  const [typed, setTyped] = useState<string>();
  const thisMonth = currentMonth();
  const value = month ?? thisMonth;

  function select(next: string) {
    setTyped(undefined);
    onChange(next === thisMonth ? undefined : next);
  }

  return (
    <div className="panel analysis__row">
      <label>
        月份
        <input
          type="month"
          value={typed ?? value}
          min="2000-01"
          max={thisMonth}
          onChange={({ target }) => {
            if (target.value >= '2000-01' && target.value <= thisMonth)
              select(target.value);
            else setTyped(target.value);
          }}
          onBlur={() => setTyped(undefined)}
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
