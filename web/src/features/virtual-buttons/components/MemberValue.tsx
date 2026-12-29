import { useState } from 'react';
import type { GroupCandidate } from '../model/virtual-button';

/** 每台設備要寫入的值，選法與設備卡片一致：按鈕給選單、滑桿給滑桿、其他數值填數字。 */
export function MemberValue({
  member,
  value: stored,
  disabled,
  onChange,
}: {
  member: GroupCandidate;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  // 拖動或輸入中的值，放開或離開欄位才儲存
  const [value, setValue] = useState(stored);
  const commit = () => {
    if (value !== stored) onChange(value);
  };
  const { point, equipment, options, range } = member;
  const label = `${equipment.name} ${point.pointName} 的值`;
  // 設備卡片是按鈕（開關、檔位、狀態）：給選單
  if (options)
    return (
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    );
  // 設備卡片是滑桿（無段調光、無段色溫）：給滑桿
  if (range)
    return (
      <span className="control-groups__value control-groups__value--slider">
        <input
          type="range"
          aria-label={label}
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          disabled={disabled}
          onChange={(event) => setValue(Number(event.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <output>
          {value}
          {range.unit}
        </output>
      </span>
    );
  // 其他數值（例如空調設定溫度）：填數字
  return (
    <span className="control-groups__value">
      <input
        type="number"
        aria-label={label}
        value={value}
        disabled={disabled}
        step="any"
        onChange={(event) => setValue(Number(event.target.value))}
        onBlur={commit}
      />
      {point.unit && <span>{point.unit}</span>}
    </span>
  );
}
