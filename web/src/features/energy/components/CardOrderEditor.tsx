import { PageSave } from '@/shared/ui';
import { useState } from 'react';
import { Link } from 'react-router';
import { moveTo, useRevisionDraft } from '@/shared/lib';
import {
  type MeterKind,
  flushStagedSync,
  liveReadings,
  loadEquipmentData,
  saveEquipmentData,
  displayedItems,
  meterKindNames,
  siteInfo,
} from '@/features/equipment';
import { saveCardOrder, type EnergySettings } from '../api/energy-store';
import { orderCards } from '../model/card-order';
import { meterColors } from '../model/meter-colors';
import { useCardDrag } from '../hooks/use-card-drag';
import { useDirtyReport } from '../hooks/use-dirty-report';
import { MeterDisplayPicker } from './MeterDisplayPicker';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { EnergyMeterCard } from './EnergyMeterCard';
import {
  meterCards,
  withDisplay,
  withDisplays,
  type CardDisplays,
  type MeterCard,
} from '../model/meters';

type CardDraft = {
  readonly equipmentIds: readonly string[];
  /** 各卡片自選的顯示項目；只影響畫面，不動點位 */
  readonly displays: CardDisplays;
};

/** 工程區的卡片分頁：調整順序與每張卡片的顯示項目。 */
export function CardOrderEditor({
  kind,
  settings,
  onReload,
  onDirtyChange,
}: {
  kind: MeterKind;
  settings: EnergySettings;
  /** 儲存後重新讀取；失敗時也重新讀取，取得最新的修訂號 */
  onReload: () => Promise<unknown>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const order = settings.orders[kind];
  const [data, setData] = useState(loadEquipmentData);
  const form = useRevisionDraft<CardDraft>({
    saved: { equipmentIds: order.equipmentIds, displays: {} },
    save: async ({ equipmentIds, displays }) => {
      await saveCardOrder(kind, { revision: order.revision, equipmentIds });
      if (Object.keys(displays).length === 0) return;
      // 以目前的設備資料為準，開著畫面時別人改過的設備不會被改回去
      const next = withDisplays(loadEquipmentData(), displays);
      saveEquipmentData(next);
      flushStagedSync();
      setData(next);
    },
    reload: onReload,
    savedNotice: '已儲存。',
  });
  const { displays } = form.current;
  const cards = orderCards(
    meterCards(data, liveReadings, kind),
    form.current.equipmentIds,
  );
  const [site] = useState(siteInfo);
  const colorOf = meterColors(
    kind === 'electric' ? settings.virtualMeters : [],
    cards.map(({ equipment }) => equipment),
    order.equipmentIds,
  );
  const [history, setHistory] = useState<MeterCard>();
  const ids = cards.map(({ equipment }) => equipment.id);
  useDirtyReport(form.edited, onDirtyChange);

  function move(id: string, index: number) {
    if (ids.indexOf(id) === index) return;
    form.change({ displays, equipmentIds: moveTo(ids, id, index) });
  }

  const { drag, start, over, finish } = useCardDrag(ids, move);

  return (
    <>
      <form
        className="energy energy--dense"
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        {cards.length === 0 ? (
          <p className="panel">尚未建立{meterKindNames[kind]}。</p>
        ) : (
          <>
            <div className="energy__toolbar">
              <p className="energy__hint">
                拖曳卡片到另一張卡片上，即可移到該位置；也可用箭頭按鈕調整。監控區依此順序顯示。
              </p>
              <PageSave
                dirty={form.edited}
                saving={form.saving}
                status={form.notice}
                error={form.problem}
              />
            </div>
            <ul
              className="energy__cards"
              data-dragging={drag ? true : undefined}
            >
              {cards.map((source, index) => {
                const { id, name, pageId } = source.equipment;
                const shown =
                  displays[id] ??
                  displayedItems(source.equipment).map(({ key }) => key);
                // 每次重算，讀值才會跟著即時推送更新
                const card = withDisplay(source, data, liveReadings, shown);
                return (
                  <li
                    key={id}
                    className="energy-card"
                    data-card={id}
                    data-dragged={drag?.id === id || undefined}
                    data-over={drag?.over === id || undefined}
                    onPointerDown={(event) => start(event, id)}
                    onPointerMove={over}
                    onPointerUp={() => finish(true)}
                    onPointerCancel={() => finish(false)}
                  >
                    <div className="energy-card__tools">
                      <span className="energy-card__handle" aria-hidden="true">
                        ⠿ 拖曳
                      </span>
                      <button
                        type="button"
                        aria-label={`${name}往前移`}
                        disabled={index === 0}
                        onClick={() => move(id, index - 1)}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label={`${name}往後移`}
                        disabled={index === cards.length - 1}
                        onClick={() => move(id, index + 1)}
                      >
                        →
                      </button>
                      <button
                        type="button"
                        aria-label={`查看${name}歷史趨勢`}
                        onClick={() => setHistory(source)}
                      >
                        歷史趨勢
                      </button>
                      <Link
                        to={`/engineering?step=points&equipment=${encodeURIComponent(id)}`}
                      >
                        修改設定
                      </Link>
                    </div>
                    <MeterDisplayPicker
                      kind={kind}
                      shown={shown}
                      onChange={(next) =>
                        form.change({
                          equipmentIds: ids,
                          displays: { ...displays, [id]: next },
                        })
                      }
                    />
                    <EnergyMeterCard
                      card={card}
                      borderColor={colorOf(id)}
                      place={site.pageName(pageId)}
                    />
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </form>
      {history && (
        <MeterHistoryDialog
          kind={kind}
          id={history.equipment.id}
          name={history.equipment.name}
          place={site.pageName(history.equipment.pageId)}
          onClose={() => setHistory(undefined)}
        />
      )}
    </>
  );
}
