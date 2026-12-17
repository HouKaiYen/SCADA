import { useSearchParams } from 'react-router';
import type { MeterKind } from '@/features/equipment';
import { analysisViews, type AnalysisView } from '../model/energy-analysis';
import './energy-analysis.css';

const viewOf = (kind: MeterKind, value: string | null): AnalysisView => {
  return analysisViews(kind).some(({ key }) => key === value)
    ? (value as AnalysisView)
    : 'cards';
};

/** 目前顯示的內容存在網址 ?view=，重新整理後保留。 */
export function useAnalysisView(kind: MeterKind) {
  const [search, setSearch] = useSearchParams();
  return [
    viewOf(kind, search.get('view')),
    (next: AnalysisView) =>
      setSearch(
        (current) => {
          const query = new URLSearchParams(current);
          if (next === 'cards') query.delete('view');
          else query.set('view', next);
          return query;
        },
        { replace: true },
      ),
  ] as const;
}

/** 電表、水表分頁底下切換要顯示的內容。 */
export function AnalysisViews({
  kind,
  current,
  onChange,
}: {
  kind: MeterKind;
  current: AnalysisView;
  onChange: (view: AnalysisView) => void;
}) {
  return (
    <div className="analysis-views" role="group" aria-label="顯示內容">
      {analysisViews(kind).map(({ key, label }) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === current}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
