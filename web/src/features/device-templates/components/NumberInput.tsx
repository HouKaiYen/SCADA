import { useState } from 'react';

/** 數字欄位：保留輸入文字，空白或非數字回報 NaN，由範本檢查列出問題。 */
export function NumberInput({
  value,
  onChange,
  label,
  width = 6,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  width?: number;
}) {
  const [text, setText] = useState(Number.isNaN(value) ? '' : String(value));
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      size={width}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const trimmed = event.target.value.trim();
        onChange(trimmed === '' ? Number.NaN : Number(trimmed));
      }}
    />
  );
}
