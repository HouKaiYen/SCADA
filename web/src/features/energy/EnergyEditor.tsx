import { useRef, useState, type PointerEvent } from 'react';
import { moveTo } from '../../shared/ordering/ordering';
import type { MeterKind } from '../io/io';
import { demoReadings, loadIo } from '../io/io-store';
import { meterKindNames } from '../io/meter';
import { siteInfo } from '../io/point-shared';
import {
  loadCardOrder,
  mergeOrder,
  orderCards,
  saveCardOrder,
} from './card-order';
import { EnergyPages } from './EnergyPages';
import { historySource } from './history-source';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { VirtualMeterSettings } from './VirtualMeterSettings';
import { loadVirtualMeters } from './virtual-meter';
import { MeterCardView } from './MeterCardView';
import { meterCards, type MeterCard } from './meters';
import './energy.css';

/** 工程區能源管理圖控：顯示已建立的卡片並調整順序，電表與水表分頁。 */
export function EnergyEditor({ kind }: { kind: MeterKind }) {
  const [cards, setCards] = useState(() =>
    orderCards(meterCards(loadIo(), demoReadings, kind), loadCardOrder()),
  );
  const [site] = useState(siteInfo);
  const [virtuals, setVirtuals] = useState(loadVirtualMeters);
  const [history, setHistory] = useState<MeterCard>();
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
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
      target.closest('a, button') ||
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

  return (
    <>
      <form
        className="energy"
        onSubmit={(event) => {
          event.preventDefault();
          saveCardOrder(mergeOrder(loadCardOrder(), ids));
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
              {cards.map((card, index) => {
                const { id, name, floorId } = card.equipment;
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
                        onClick={() => setHistory(card)}
                      >
                        歷史趨勢
                      </button>
                      <a
                        href={`/engineering?step=points&equipment=${encodeURIComponent(id)}`}
                      >
                        修改設定
                      </a>
                    </div>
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
        <VirtualMeterSettings saved={virtuals} onSaved={setVirtuals} />
      )}
    </>
  );
}
