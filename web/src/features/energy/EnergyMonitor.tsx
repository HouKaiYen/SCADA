import { useMemo, useState } from 'react';
import type { MeterKind } from '@/features/io/io';
import { demoReadings, loadIo } from '@/features/io/io-store';
import { meterKindNames } from '@/features/io/meter';
import { siteInfo } from '@/features/io/point-shared';
import { loadCardOrder, orderCards } from './card-order';
import { AnalysisViews, useAnalysisView } from './AnalysisViews';
import { EnergyAnalysis } from './EnergyAnalysis';
import { EnergyPages } from './EnergyPages';
import { LoadSheddingCard } from './LoadSheddingCard';
import { MeterCardView } from './MeterCardView';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { historySource } from './history-source';
import { meterCards, type MeterCard } from './meters';
import {
  loadVirtualMeters,
  virtualCard,
  virtualPlace,
  type VirtualMeter,
} from './virtual-meter';
import './energy.css';

type Open = {
  name: string;
  place: string;
  card: MeterCard;
  item?: VirtualMeter;
};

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
      members: all.filter(({ equipment }) =>
        item.memberIds.includes(equipment.id),
      ),
    }));
  });
  const [open, setOpen] = useState<Open & { members?: MeterCard[] }>();
  const [view, setView] = useAnalysisView(kind);

  const series = useMemo(
    () => open && historySource(open.card, open.members),
    [open],
  );

  return (
    <div className="energy">
      <div className="energy__toolbar">
        <EnergyPages base="/monitoring/subsystems/energy" current={kind} />
        {view === 'cards' && <span>點卡片查看歷史趨勢 · 目前為示範數據</span>}
      </div>
      <AnalysisViews kind={kind} current={view} onChange={setView} />
      {view !== 'cards' ? (
        <EnergyAnalysis kind={kind} view={view} />
      ) : (
        <>
          {kind === 'electric' && <LoadSheddingCard />}
          {cards.length === 0 && virtuals.length === 0 ? (
            <p className="panel">
              尚未建立{meterKindNames[kind]}，請由工程人員在「設備與點位」新增。
            </p>
          ) : (
            <ul className="energy__cards">
              {/* 虛擬電表排在實體電表之前 */}
              {virtuals.map(({ item, card, members }) => (
                <li key={card.equipment.id}>
                  <MeterCardView
                    card={card}
                    place={virtualPlace(item)}
                    onOpen={() =>
                      setOpen({
                        name: item.name,
                        place: virtualPlace(item),
                        card,
                        item,
                        members,
                      })
                    }
                  />
                </li>
              ))}
              {cards.map((card) => {
                const place = site.floorName(card.equipment.floorId);
                return (
                  <li key={card.equipment.id}>
                    <MeterCardView
                      card={card}
                      place={place}
                      onOpen={() =>
                        setOpen({ name: card.equipment.name, place, card })
                      }
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {open && series && (
        <MeterHistoryDialog
          kind={kind}
          virtual={open.item !== undefined}
          name={open.name}
          place={open.place}
          powerOf={series}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}
