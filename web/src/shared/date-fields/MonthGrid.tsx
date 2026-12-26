import { useState } from 'react';
import { StepHeader } from './StepHeader';
import { toDay, within } from './date-text';
import './date-fields.css';

/** 一年十二個月的按鈕；可直接放在頁面上，也用在月份欄位的選擇視窗。 */
export function MonthGrid({
  value,
  min,
  max,
  onChange,
}: {
  /** YYYY-MM */
  value: string;
  min?: string;
  max?: string;
  onChange: (month: string) => void;
}) {
  const chosen = Number((value || toDay(new Date())).slice(0, 4));
  const [shown, setShown] = useState({ year: chosen, for: value });
  // 從外部換了月份時，跟著顯示那一年
  if (shown.for !== value) setShown({ year: chosen, for: value });
  const { year } = shown;
  const show = (next: number) => setShown({ year: next, for: value });
  return (
    <div className="month-grid">
      <StepHeader
        unit="年"
        previous={within(`${year - 1}-12`, min)}
        next={within(`${year + 1}-01`, undefined, max)}
        onStep={(step) => show(year + step)}
      >
        <strong aria-live="polite">{year} 年</strong>
      </StepHeader>
      <div className="month-grid__months">
        {Array.from({ length: 12 }, (_, index) => {
          const month = `${year}-${String(index + 1).padStart(2, '0')}`;
          return (
            <button
              key={month}
              type="button"
              aria-label={`${year} 年 ${index + 1} 月`}
              aria-pressed={month === value}
              data-current={month === value || undefined}
              disabled={!within(month, min, max)}
              onClick={() => onChange(month)}
            >
              {index + 1} 月
            </button>
          );
        })}
      </div>
    </div>
  );
}
