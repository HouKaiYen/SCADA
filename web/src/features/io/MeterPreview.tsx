import { meterCard } from '@/features/energy/meters';
import { MeterCardView } from '@/features/energy/MeterCardView';
import type { Equipment, IoData } from './io';
import { demoReadings } from './io-store';
import { siteInfo } from './point-shared';
import type { Simulation } from './simulation';
import './meter.css';

/** 電表與水表不放在平面圖，預覽能源管理的卡片。 */
export function MeterPreview({
  equipment,
  data,
  sim,
}: {
  equipment: Equipment;
  data: IoData;
  sim: Simulation;
}) {
  return (
    <section className="equipment-preview" aria-label="能源管理卡片預覽">
      <div className="preview-head">
        <strong>能源管理卡片預覽</strong>
        <span className="hint">
          未模擬的點位顯示實際讀值（預覽版為示範資料）；在「模擬」欄可改為模擬值。
        </span>
      </div>
      <div className="meter-preview">
        <MeterCardView
          card={meterCard(equipment, data, demoReadings, sim)}
          place={siteInfo().floorName(equipment.floorId)}
        />
      </div>
    </section>
  );
}
