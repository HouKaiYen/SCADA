import { useState } from 'react';
import type { MeterKind } from '../io/io';
import { demoReadings, loadIo } from '../io/io-store';
import { meterKindNames } from '../io/meter';
import { siteInfo } from '../io/point-shared';
import { loadCardOrder, orderCards } from './card-order';
import { EnergyPages } from './EnergyPages';
import { MeterCardView } from './MeterCardView';
import { meterCards } from './meters';
import { loadVirtualMeters, virtualCard, virtualPlace } from './virtual-meter';
import './energy.css';

/** 監控區：「設備與點位」建立的表各一張卡片，電表與水表分頁。 */
export function EnergyMonitor({ kind }: { kind: MeterKind }) {
  const [cards] = useState(() =>
    orderCards(meterCards(loadIo(), demoReadings, kind), loadCardOrder()),
  );
  const [site] = useState(siteInfo);
  // 虛擬電表只出現在電表頁
  const [virtuals] = useState(() => {
    if (kind !== 'electric') return [];
    const all = meterCards(loadIo(), demoReadings, 'electric');
    return loadVirtualMeters().map((item) => ({
      item,
      card: virtualCard(item, all),
    }));
  });
  return (
    <div className="energy">
      <div className="energy__toolbar">
        <EnergyPages base="/monitoring/subsystems/energy" current={kind} />
        <span>目前為示範數據</span>
      </div>
      {cards.length === 0 && virtuals.length === 0 ? (
        <p className="panel">
          尚未建立{meterKindNames[kind]}，請由工程人員在「設備與點位」新增。
        </p>
      ) : (
        <ul className="energy__cards">
          {cards.map((card) => (
            <li key={card.equipment.id}>
              <MeterCardView
                card={card}
                place={site.floorName(card.equipment.floorId)}
              />
            </li>
          ))}
          {virtuals.map(({ item, card }) => (
            <li key={card.equipment.id}>
              <MeterCardView card={card} place={virtualPlace(item)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
