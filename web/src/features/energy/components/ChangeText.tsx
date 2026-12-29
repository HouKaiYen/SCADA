/** 增減百分比；沒有基準可比時顯示「—」。 */
export function ChangeText({ value }: { value: number | undefined }) {
  if (value === undefined) return '—';
  if (Math.abs(value) < 0.05) return '持平';
  return (
    <span className={value > 0 ? 'is-up' : 'is-down'}>
      {value > 0 ? '▲' : '▼'} {Math.abs(value).toFixed(1)}%
    </span>
  );
}
