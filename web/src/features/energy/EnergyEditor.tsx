import { useRef, useState, type PointerEvent } from 'react';
import { moveTo } from '@/shared/ordering/ordering';
import type { MeterItemKey, MeterKind } from '@/features/io/io';
import { demoReadings, loadIo, saveIo } from '@/features/io/io-store';
import {
  displayedItems,
  meterItems,
  meterKindNames,
  meterSettings,
} from '@/features/io/meter';
import { siteInfo } from '@/features/io/point-shared';
import {
  loadCardOrder,
  mergeOrder,
  orderCards,
  saveCardOrder,
} from './card-order';
import { AnalysisViews, useAnalysisView } from './AnalysisViews';
import { EnergyAnalysis } from './EnergyAnalysis';
import { EnergyPages } from './EnergyPages';
import { historySource } from './history-source';
import {
  loadSamplingDefaults,
  meterPoints,
} from '@/features/io/history-sampling';
import { SamplingDefaultsPanel } from '@/features/io/SamplingDefaultsPanel';
import { LoadSheddingSettings } from './LoadSheddingSettings';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { VirtualMeterSettings } from './VirtualMeterSettings';
import { loadVirtualMeters } from './virtual-meter';
import { MeterCardView } from './MeterCardView';
import { meterCards, withDisplay, type MeterCard } from './meters';
import './energy.css';

/** 工程區能源管理圖控：顯示已建立的卡片並調整順序，電表與水表分頁。 */
export function EnergyEditor({ kind }: { kind: MeterKind }) {
  const [data] = useState(loadIo);
  const [cards, setCards] = useState(() =>
    orderCards(meterCards(data, demoReadings, kind), loadCardOrder()),
  );
  // 各卡片自選的顯示項目（尚未儲存的變更）；只影響畫面，不動點位
  const [displays, setDisplays] = useState<
    Readonly<Record<string, readonly MeterItemKey[]>>
  >({});
  const [site] = useState(siteInfo);
  const [virtuals, setVirtuals] = useState(loadVirtualMeters);
  const [sampling, setSampling] = useState(loadSamplingDefaults);
  const [history, setHistory] = useState<MeterCard>();
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [view, setView] = useAnalysisView(kind);
  const pointer = useRef<number | undefined>(undefined);
  const [drag, setDrag] = useState<{ id: string; over?: string }>();
  const ids = cards.map(({ equipment }) => equipment.id);

  function move(id: string, index: number) {
    if (ids.indexOf(id) === index) return;
    setCards(orderCards(cards, moveTo(ids, id, index)));
    setDirty(true);
    setSaved(false);
  }

  function start(event: PointerEvent<HTMLLIElement>, id: string) {
    const target = event.target as Element;
    // 觸控只能從把手拖曳，卡片其他位置保留給捲動
    if (
      event.button !== 0 ||
      target.closest('a, button, summary, input, label') ||
      (event.pointerType !== 'mouse' && !target.closest('.energy-card__handle'))
    )
      return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = event.pointerId;
    setDrag({ id });
  }

  function over(event: PointerEvent) {
    if (pointer.current !== event.pointerId || !drag) return;
    const card = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-card]');
    const next = card?.dataset.card;
    const target = next === drag.id ? undefined : next;
    if (target !== drag.over) setDrag({ id: drag.id, over: target });
  }

  function finish(drop: boolean) {
    if (drop && drag?.over) move(drag.id, ids.indexOf(drag.over));
    pointer.current = undefined;
    setDrag(undefined);
  }

  if (view !== 'cards')
    return (
      <div className="energy">
        <div className="energy__toolbar">
          <EnergyPages base="/engineering/graphics/energy" current={kind} />
        </div>
        <AnalysisViews kind={kind} current={view} onChange={setView} />
        <EnergyAnalysis kind={kind} view={view} engineering />
      </div>
    );

  return (
    <>
      <SamplingDefaultsPanel
        points={meterPoints(data)}
        saved={sampling}
        onSaved={setSampling}
      />
      <form
        className="energy"
        onSubmit={(event) => {
          event.preventDefault();
          saveCardOrder(mergeOrder(loadCardOrder(), ids));
          if (Object.keys(displays).length)
            saveIo({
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
        }}
      >
        <div className="energy__toolbar">
          <EnergyPages
            base="/engineering/graphics/energy"
            current={kind}
            onLeave={() =>
              !dirty || window.confirm('有未儲存的變更，要放棄並切換頁面嗎？')
            }
          />
          <a href="/engineering?step=points">
            ＋ 到「設備與點位」新增{meterKindNames[kind]}
          </a>
          <span>目前為示範數據</span>
        </div>
        <AnalysisViews
          kind={kind}
          current={view}
          onChange={(next) => {
            if (!dirty || window.confirm('有未儲存的變更，要放棄並切換嗎？'))
              setView(next);
          }}
        />
        {cards.length === 0 ? (
          <p className="panel">尚未建立{meterKindNames[kind]}。</p>
        ) : (
          <>
            <p className="energy__hint">
              拖曳卡片到另一張卡片上，即可移到該位置；也可用箭頭按鈕調整。監控區依此順序顯示。
            </p>
            <ul
              className="energy__cards"
              data-dragging={drag ? true : undefined}
            >
              {cards.map((source, index) => {
                const { id, name, floorId } = source.equipment;
                const shown =
                  displays[id] ??
                  displayedItems(source.equipment).map(({ key }) => key);
                const card = displays[id]
                  ? withDisplay(source, data, demoReadings, displays[id])
                  : source;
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
                      <a
                        href={`/engineering?step=points&equipment=${encodeURIComponent(id)}`}
                      >
                        修改設定
                      </a>
                    </div>
                    <details className="energy-card__display">
                      <summary>
                        顯示項目（{shown.length}／{meterItems[kind].length}）
                      </summary>
                      <div className="energy-card__display-items">
                        {meterItems[kind].map((item) => {
                          const on = shown.includes(item.key);
                          return (
                            <label key={item.key}>
                              <input
                                type="checkbox"
                                checked={on}
                                // 至少保留一項
                                disabled={on && shown.length === 1}
                                onChange={() => {
                                  setDisplays({
                                    ...displays,
                                    [id]: on
                                      ? shown.filter((key) => key !== item.key)
                                      : [...shown, item.key],
                                  });
                                  setDirty(true);
                                  setSaved(false);
                                }}
                              />
                              {item.label}
                            </label>
                          );
                        })}
                      </div>
                    </details>
                    <MeterCardView
                      card={card}
                      place={site.floorName(floorId)}
                    />
                  </li>
                );
              })}
            </ul>
            <div className="energy__toolbar">
              <button className="primary" disabled={!dirty}>
                儲存圖控
              </button>
              <output aria-live="polite">
                {dirty ? '有未儲存的變更。' : saved ? '已儲存。' : ''}
              </output>
            </div>
          </>
        )}
      </form>
      {history && (
        <MeterHistoryDialog
          kind={kind}
          name={history.equipment.name}
          place={site.floorName(history.equipment.floorId)}
          powerOf={historySource(history, undefined)}
          onClose={() => setHistory(undefined)}
        />
      )}
      {kind === 'electric' && (
        <>
          <VirtualMeterSettings saved={virtuals} onSaved={setVirtuals} />
          <LoadSheddingSettings virtuals={virtuals} />
        </>
      )}
    </>
  );
}
