import { meterCard } from '../model/meters';
import { EnergyMeterCard } from './EnergyMeterCard';
import {
  type Equipment,
  type EquipmentData,
  liveReadings,
  siteInfo,
} from '@/features/equipment';

/** 電表與水表不放在平面圖，預覽能源管理的卡片。 */
export function MeterPreview({
  equipment,
  data,
}: {
  equipment: Equipment;
  data: EquipmentData;
}) {
  return (
    <section className="equipment-preview" aria-label="能源管理卡片預覽">
      <div className="preview-head">
        <strong>能源管理卡片預覽</strong>
        <span className="hint">顯示點位目前的實際讀值。</span>
      </div>
      <div className="meter-preview">
        <EnergyMeterCard
          card={meterCard(equipment, data, liveReadings)}
          place={siteInfo().pageName(equipment.pageId)}
        />
      </div>
    </section>
  );
}
