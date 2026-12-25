import { useId } from 'react';

export function SecondsInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (seconds: number) => void;
}) {
  const id = useId();
  return (
    <span className="rule-field rule-field--labeled">
      <label htmlFor={id}>{label}</label>
      <span className="rule-field__inline">
        <input
          id={id}
          type="number"
          min={0}
          step={1}
          value={value}
          onChange={(event) =>
            onChange(Math.max(0, Number(event.target.value) || 0))
          }
        />
        秒
      </span>
    </span>
  );
}
