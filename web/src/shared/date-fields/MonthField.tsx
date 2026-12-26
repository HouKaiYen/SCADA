import { MonthGrid } from './MonthGrid';
import { PickerField, type FieldProps } from './PickerField';
import { parseMonth, slashed } from './date-text';

/** 月份欄位，值為 YYYY-MM。 */
export function MonthField({
  min,
  max,
  ...field
}: FieldProps & { min?: string; max?: string }) {
  return (
    <PickerField
      {...field}
      text={slashed(field.value)}
      parse={parseMonth}
      complete={/^\d{4}[-/.]?\d{2}$/}
      placeholder="年/月"
      panelLabel="選擇月份"
      icon={<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />}
      panel={(choose) => (
        <MonthGrid value={field.value} min={min} max={max} onChange={choose} />
      )}
    />
  );
}
