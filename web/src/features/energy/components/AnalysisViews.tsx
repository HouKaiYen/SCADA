import { useSearchParams } from 'react-router';
import type { MeterKind } from '@/features/equipment';
import { SegmentedTabs } from '@/shared/ui';
import {
  energyViews,
  type AnalysisView,
  type EnergyView,
} from '../model/energy-analysis';

/** 目前顯示的內容存在網址 ?view=，重新整理後保留。 */
export function useAnalysisView<View extends EnergyView = AnalysisView>(
  kind: MeterKind,
  engineering = false,
) {
  const [search, setSearch] = useSearchParams();
  const wanted = search.get('view');
  const view =
    energyViews(kind, engineering).find(({ key }) => key === wanted)?.key ??
    'cards';
  return [
    view as View,
    (next: View) =>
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
export function AnalysisViews<View extends EnergyView>({
  kind,
  engineering,
  current,
  onChange,
}: {
  kind: MeterKind;
  engineering?: boolean;
  current: View;
  onChange: (view: View) => void;
}) {
  return (
    <SegmentedTabs
      label="顯示內容"
      options={energyViews(kind, engineering).map(({ key, label }) => ({
        value: key as View,
        label,
      }))}
      value={current}
      onChange={onChange}
    />
  );
}
