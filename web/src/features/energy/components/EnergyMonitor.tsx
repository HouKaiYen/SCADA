import { useMemo, useState } from 'react';
import {
  type MeterKind,
  liveReadings,
  loadEquipmentData,
  meterKindNames,
  siteInfo,
} from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { useMeterScreen } from '../hooks/use-meter-screen';
import type { EnergySettings } from '../api/energy-store';
import { orderCards } from '../model/card-order';
import { AnalysisViews, useAnalysisView } from './AnalysisViews';
import { EnergyAnalysis } from './EnergyAnalysis';
import { EnergyPages } from './EnergyPages';
import { LoadSheddingCard } from './LoadSheddingCard';
import { EnergyGate } from './EnergyGate';
import { EnergyMeterCard } from './EnergyMeterCard';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { historySource } from '../model/history-source';
import { meterCards, type MeterCard } from '../model/meters';
import {
  virtualCard,
  virtualPlace,
  type VirtualMeter,
} from '../model/virtual-meter';
import './energy.css';

type Open = {
  name: string;
  place: string;
  card: MeterCard;
  item?: VirtualMeter;
};

/** 監控區：「設備與點位」建立的表各一張卡片，電表與水表分頁。 */
export function EnergyMonitor({ kind }: { kind: MeterKind }) {
  const screen = useMeterScreen(kind);
  const what = `${meterKindNames[kind]}讀值`;
  if (!screen.data)
    return screen.isError ? (
      <LoadError
        what={what}
        error={screen.error}
        onRetry={() => void screen.refetch()}
      />
    ) : (
      <LoadingBlock what={what} minHeight={200} />
    );
  return (
    <EnergyGate>
      {(settings) => (
        <Monitor kind={kind} settings={settings} loadedAt={screen.data} />
      )}
    </EnergyGate>
  );
}

function Monitor({
  kind,
  settings,
  loadedAt,
}: {
  kind: MeterKind;
  settings: EnergySettings;
  /** 快照讀取的時間；重新讀取後設備與設定可能已改變 */
  loadedAt: number;
}) {
  const data = useMemo(() => {
    void loadedAt;
    return loadEquipmentData();
  }, [loadedAt]);
  const cards = orderCards(
    meterCards(data, liveReadings, kind),
    settings.orders[kind].equipmentIds,
  );
  const [site] = useState(siteInfo);
  // 虛擬電表只出現在電表頁
  const virtuals =
    kind === 'electric'
      ? settings.virtualMeters.map((item) => ({
          item,
          card: virtualCard(item, cards),
          members: cards.filter(({ equipment }) =>
            item.memberIds.includes(equipment.id),
          ),
        }))
      : [];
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
        {view === 'cards' && (
          <span>點卡片查看歷史趨勢 · 趨勢圖目前為示範數據</span>
        )}
      </div>
      <AnalysisViews kind={kind} current={view} onChange={setView} />
      {view !== 'cards' ? (
        <EnergyAnalysis kind={kind} view={view} settings={settings} />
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
                  <EnergyMeterCard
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
                const place = site.pageName(card.equipment.pageId);
                return (
                  <li key={card.equipment.id}>
                    <EnergyMeterCard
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
