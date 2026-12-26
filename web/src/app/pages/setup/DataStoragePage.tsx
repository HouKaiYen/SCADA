import {
  loadEquipmentData,
  meterPoints,
  SamplingDefaultsSection,
} from '@/features/equipment';
import { HistoryRetentionSection } from './HistoryRetentionSection';

/** ⑧ 資料儲存：歷史讀值保存多久、水電表多久存一次。 */
export function DataStoragePage() {
  return (
    <>
      <HistoryRetentionSection />
      <SamplingDefaultsSection points={meterPoints(loadEquipmentData())} />
    </>
  );
}
