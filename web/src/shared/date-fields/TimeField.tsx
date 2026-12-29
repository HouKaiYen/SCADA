import { useLayoutEffect, useRef } from 'react';
import { PickerField, type FieldProps } from './PickerField';
import { parseTime } from './date-text';

const numbers = (count: number, step: number) =>
  Array.from({ length: count }, (_, index) =>
    String(index * step).padStart(2, '0'),
  );
const hours = numbers(24, 1);
const minutes = numbers(12, 5);

/** 時間欄位，值為 24 小時制的 HH:mm；視窗以 5 分鐘為單位，其他分鐘可直接輸入。 */
export function TimeField(field: FieldProps) {
  return (
    <PickerField
      {...field}
      text={field.value}
      parse={parseTime}
      complete={/^\d{2}:\d{2}$/}
      placeholder="時:分"
      panelLabel="選擇時間"
      icon={
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7v5l3.5 2" />
        </>
      }
      panel={(choose) => <TimeColumns value={field.value} choose={choose} />}
    />
  );
}

function TimeColumns({
  value,
  choose,
}: {
  value: string;
  choose: (value: string, keepOpen?: boolean) => void;
}) {
  const [hour = '', minute = ''] = value.split(':');
  return (
    <div className="time-columns">
      <Column
        label="時"
        options={hours}
        value={hour}
        // 選了小時接著選分鐘，視窗先不關閉
        onChoose={(next) => choose(`${next}:${minute || '00'}`, true)}
      />
      <Column
        label="分"
        options={minutes}
        value={minute}
        onChoose={(next) => choose(`${hour || '00'}:${next}`)}
      />
    </div>
  );
}

function Column({
  label,
  options,
  value,
  onChoose,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChoose: (value: string) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  // 開啟時捲到目前的值
  useLayoutEffect(() => {
    const box = list.current;
    const current = box?.querySelector<HTMLElement>('[data-current]');
    if (box && current)
      box.scrollTop =
        current.offsetTop - (box.clientHeight - current.offsetHeight) / 2;
  }, []);
  return (
    <div className="time-columns__column">
      <span>{label}</span>
      <div ref={list} role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-label={`${option} ${label}`}
            aria-pressed={option === value}
            data-current={option === value || undefined}
            onClick={() => onChoose(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
