import { useState } from 'react';
import { Link } from 'react-router';
import { saveFailure } from '@/shared/api';
import { moveTo } from '@/shared/lib';
import {
  type MeterItemKey,
  type MeterKind,
  liveReadings,
  loadEquipmentData,
  saveEquipmentData,
  displayedItems,
  meterKindNames,
  meterSettings,
  siteInfo,
} from '@/features/equipment';
import { saveCardOrder, type EnergySettings } from '../api/energy-store';
import { orderCards } from '../model/card-order';
import { useCardDrag } from '../hooks/use-card-drag';
import { useDirtyReport } from '../hooks/use-dirty-report';
import { MeterDisplayPicker } from './MeterDisplayPicker';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { EnergyMeterCard } from './EnergyMeterCard';
import { meterCards, withDisplay, type MeterCard } from '../model/meters';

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
  const [data] = useState(loadEquipmentData);
  const [cards, setCards] = useState(() =>
    orderCards(meterCards(data, liveReadings, kind), order.equipmentIds),
  );
  // 各卡片自選的顯示項目（尚未儲存的變更）；只影響畫面，不動點位
  const [displays, setDisplays] = useState<
    Readonly<Record<string, readonly MeterItemKey[]>>
  >({});
  const [site] = useState(siteInfo);
  const [history, setHistory] = useState<MeterCard>();
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState('');
  const ids = cards.map(({ equipment }) => equipment.id);
  useDirtyReport(dirty, onDirtyChange);

  function move(id: string, index: number) {
    if (ids.indexOf(id) === index) return;
    setCards(orderCards(cards, moveTo(ids, id, index)));
    setDirty(true);
    setSaved(false);
  }

  const { drag, start, over, finish } = useCardDrag(ids, move);

  async function save() {
    setProblem('');
    try {
      await saveCardOrder(kind, {
        revision: order.revision,
        equipmentIds: ids,
      });
      if (Object.keys(displays).length)
        saveEquipmentData({
          ...data,
          equipment: data.equipment.map((item) =>
            displays[item.id]
              ? {
                  ...item,
                  meter: {
                    ...meterSettings(item, data),
                    display: displays[item.id],
                  },
                }
              : item,
          ),
        });
      setDirty(false);
      setSaved(true);
    } catch (error) {
      setProblem(saveFailure(error));
    }
    await onReload();
  }

  return (
    <>
      <form
        className="energy energy--dense"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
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
              <button className="primary" disabled={!dirty}>
                儲存圖控
              </button>
              {problem && (
                <p className="shedding__warn" role="alert">
                  {problem}
                </p>
              )}
              <output aria-live="polite">
                {dirty ? '有未儲存的變更。' : saved ? '已儲存。' : ''}
              </output>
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
                      onChange={(next) => {
                        setDisplays({ ...displays, [id]: next });
                        setDirty(true);
                        setSaved(false);
                      }}
                    />
                    <EnergyMeterCard
                      card={card}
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
