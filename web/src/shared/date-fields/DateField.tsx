import { Calendar } from './Calendar';
import { PickerField, type FieldProps } from './PickerField';
import { parseDay, slashed } from './date-text';

/** 日期欄位，值為 YYYY-MM-DD；clearable 時可清成空字串。 */
export function DateField({
  min,
  max,
  clearable = false,
  ...field
}: FieldProps & { min?: string; max?: string; clearable?: boolean }) {
  return (
    <PickerField
      {...field}
      clearable={clearable}
      text={slashed(field.value)}
      parse={parseDay}
      complete={/^\d{4}([-/.])\d{2}\1\d{2}$|^\d{8}$/}
      placeholder="年/月/日"
      panelLabel="選擇日期"
      icon={<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />}
      panel={(choose) => (
        <Calendar
          value={field.value}
          min={min}
          max={max}
          clearable={clearable}
          onChoose={choose}
        />
      )}
    />
  );
}
