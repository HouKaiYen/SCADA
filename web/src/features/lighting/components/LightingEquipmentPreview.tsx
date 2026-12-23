import { useState } from 'react';
import type {
  Equipment,
  EquipmentData,
  Simulation,
} from '@/features/equipment';
import {
  lightingColorTemps,
  lightingDimmers,
  lightingSwitches,
} from '../model/lighting';
import { LightingEquipmentCards } from './LightingEquipmentCards';

/**
 * 工程區的監控預覽：照明設備綁定的開關控制、狀態顯示與調光，畫面與監控頁相同。
 * 讀值取自「模擬」欄位，按開關與調光只在預覽內生效，不會送到設備。
 */
export function LightingEquipmentPreview({
  equipment,
  data,
  sim,
}: {
  equipment: Equipment;
  data: EquipmentData;
  sim: Simulation;
}) {
  const [commands, setCommands] = useState<Record<string, boolean>>({});
  const [levels, setLevels] = useState<Record<string, number>>({});
  const scoped = { ...data, equipment: [equipment] };
  const live = Object.fromEntries(
    Object.entries(sim).flatMap(([id, entry]) =>
      entry.value === undefined ? [] : [[id, entry.value]],
    ),
  );
  const online = (point: { id: string }) => sim[point.id]?.offline !== true;
  const switches = lightingSwitches(scoped, equipment.pageId, live, online).map(
    (item) => ({ ...item, on: commands[item.id] ?? item.on }),
  );
  const dimmers = lightingDimmers(scoped, equipment.pageId, live, online).map(
    (item) => ({ ...item, value: levels[item.id] ?? item.value }),
  );

  const colorTemps = lightingColorTemps(
    scoped,
    equipment.pageId,
    live,
    online,
  ).map((item) => ({ ...item, value: levels[item.id] ?? item.value }));

  return (
    <section className="equipment-preview" aria-label="監控預覽">
      <div className="preview-head">
        <strong>監控預覽</strong>
        <span className="hint">
          監控頁看到的開關、調光與色溫，在這裡操作只是預覽，不會送到設備。
        </span>
      </div>
      {switches.length === 0 &&
      dimmers.length === 0 &&
      colorTemps.length === 0 ? (
        <p className="hint">綁定開關控制、狀態顯示、調光或色溫後即可預覽。</p>
      ) : (
        <LightingEquipmentCards
          switches={switches}
          dimmers={dimmers}
          colorTemps={colorTemps}
          onToggle={(id, on) =>
            setCommands((current) => ({ ...current, [id]: on }))
          }
          onDim={(id, value) =>
            setLevels((current) => ({ ...current, [id]: value }))
          }
        />
      )}
    </section>
  );
}
