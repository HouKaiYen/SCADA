import { DateField } from './DateField';
import type { FieldProps } from './PickerField';
import { TimeField } from './TimeField';

/** 日期加時間，值為 YYYY-MM-DDTHH:mm 或空字串；只選日期時從 00:00 起。 */
export function DateTimeField({
  value,
  onChange,
  label,
  ...field
}: Omit<FieldProps, 'aria-label' | 'readOnly'> & {
  /** 時間欄位的名稱，例如「從」念成「從的時間」 */
  label: string;
}) {
  const [day = '', time = ''] = value.split('T');
  return (
    <span className="date-time-field">
      <DateField
        {...field}
        clearable
        value={day}
        onChange={(next) => onChange(next && `${next}T${time || '00:00'}`)}
      />
      <TimeField
        aria-label={`${label}的時間`}
        disabled={field.disabled || !day}
        value={time}
        onChange={(next) => onChange(`${day}T${next}`)}
      />
    </span>
  );
}
