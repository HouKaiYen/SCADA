import {
  meterPoints,
  PointRecordingSection,
  SamplingDefaultsSection,
  useEquipmentDraft,
} from '@/features/equipment';
import { HistoryRetentionSection } from '@/features/site';

/** ⑧ 資料儲存：歷史讀值保存多久、水電表多久存一次、其他數值要不要記錄。 */
export function DataStoragePage() {
  const { data, change } = useEquipmentDraft();
  return (
    <div className="data-storage">
      <HistoryRetentionSection />
      <SamplingDefaultsSection points={meterPoints(data)} />
      <PointRecordingSection data={data} onChange={change} />
    </div>
  );
}
