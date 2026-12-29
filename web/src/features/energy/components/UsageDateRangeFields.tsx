import { DateField } from '@/shared/date-fields';

export function UsageDateRangeFields({
  dates,
  today,
  error,
  onChange,
}: {
  dates: { readonly from: string; readonly to: string };
  today: string;
  error: string | null;
  onChange: (field: 'from' | 'to', value: string) => void;
}) {
  return (
    <div className="analysis__date-range">
      <label className="analysis__field">
        開始日期
        <DateField
          aria-label="開始日期"
          value={dates.from}
          max={today}
          onChange={(value) => onChange('from', value)}
        />
      </label>
      <label className="analysis__field">
        結束日期
        <DateField
          aria-label="結束日期"
          value={dates.to}
          max={today}
          onChange={(value) => onChange('to', value)}
        />
      </label>
      {error && (
        <p className="analysis__warn" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
