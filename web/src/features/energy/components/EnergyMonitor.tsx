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
import { meterColors } from '../model/meter-colors';
import { AnalysisViews, useAnalysisView } from './AnalysisViews';
import { EnergyAnalysis } from './EnergyAnalysis';
import { EnergyPages } from './EnergyPages';
import { LoadSheddingCard } from './LoadSheddingCard';
import { EnergyGate } from './EnergyGate';
import { EnergyMeterCard } from './EnergyMeterCard';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { measuredCards, meterCards, type MeterCard } from '../model/meters';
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
  const measured = measuredCards(data, liveReadings, kind);
  // 虛擬電表只出現在電表頁
  const virtuals =
    kind === 'electric'
      ? settings.virtualMeters.map((item) => ({
          item,
          card: virtualCard(item, measured),
        }))
      : [];
  const colorOf = meterColors(
    virtuals.map(({ item }) => item),
    cards.map(({ equipment }) => equipment),
    settings.orders[kind].equipmentIds,
  );
  const [open, setOpen] = useState<Open>();
  const [view, setView] = useAnalysisView(kind);

  return (
    <div className="energy" data-wide>
      <div className="energy__toolbar">
        <EnergyPages current={kind} />
        <AnalysisViews kind={kind} current={view} onChange={setView} />
        {view === 'cards' && <span>點卡片查看歷史趨勢</span>}
      </div>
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
              {virtuals.map(({ item, card }) => (
                <li key={card.equipment.id}>
                  <EnergyMeterCard
                    card={card}
                    color={colorOf(item.id)}
                    place={virtualPlace(item)}
                    onOpen={() =>
                      setOpen({
                        name: item.name,
                        place: virtualPlace(item),
                        card,
                        item,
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
                      color={colorOf(card.equipment.id)}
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
      {open && (
        <MeterHistoryDialog
          kind={kind}
          id={open.item?.id ?? open.card.equipment.id}
          virtual={open.item !== undefined}
          name={open.name}
          place={open.place}
          onClose={() => setOpen(undefined)}
        />
      )}
    </div>
  );
}
