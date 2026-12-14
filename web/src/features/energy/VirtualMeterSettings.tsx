import { useState } from 'react';
import { demoReadings, loadIo } from '../io/io-store';
import { siteInfo } from '../io/point-shared';
import { historySource } from './history-source';
import { loadLoadShedding } from './load-shedding';
import { MeterCardView } from './MeterCardView';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { meterCards } from './meters';
import {
  saveVirtualMeters,
  sumItems,
  virtualCard,
  virtualEquipmentId,
  virtualPlace,
  virtualProblems,
  type VirtualMeter,
} from './virtual-meter';

let counter = 0;
const newId = () => `v${Date.now().toString(36)}${(counter += 1)}`;

/** 電表頁：把數顆實體電表加總成虛擬電表（空調、動力、插座、電梯、全部…）。 */
export function VirtualMeterSettings({
  saved,
  onSaved,
}: {
  saved: readonly VirtualMeter[];
  onSaved: (list: readonly VirtualMeter[]) => void;
}) {
  const [data] = useState(loadIo);
  const [site] = useState(siteInfo);
  const [draft, setDraft] = useState(saved);
  const [notice, setNotice] = useState('');
  const [open, setOpen] = useState<VirtualMeter>();

  const cards = meterCards(data, demoReadings, 'electric');
  const physicalIds = cards.map(({ equipment }) => equipment.id);
  const problems = virtualProblems(draft, physicalIds);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  // 被需量卸載當作來源的虛擬電表不能直接刪除
  const source = loadLoadShedding().sourceId;
  const blocked = saved.find(
    (item) =>
      source === virtualEquipmentId(item.id) &&
      !draft.some(({ id }) => id === item.id),
  );

  const edit = (id: string, patch: Partial<VirtualMeter>) => {
    setDraft(
      draft.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
    setNotice('');
  };

  return (
    <section className="panel virtual" aria-label="虛擬電表">
      <div className="shedding__head">
        <h2>虛擬電表</h2>
        <button
          type="button"
          onClick={() => {
            setDraft([...draft, { id: newId(), name: '', memberIds: [] }]);
            setNotice('');
          }}
        >
          ＋ 新增虛擬電表
        </button>
      </div>
      <p className="shedding__hint">
        把數顆實體電表的功率與累計電量加總成一張卡片，例如空調、動力、插座、電梯或全部。同一顆電表可屬於多個虛擬電表；電壓、電流等不能相加的項目不顯示。
      </p>
      {draft.length === 0 && (
        <p className="shedding__hint">尚未建立虛擬電表。</p>
      )}
      <ul className="virtual__list">
        {draft.map((item) => (
          <li key={item.id} className="virtual__item">
            <div className="virtual__row">
              <input
                aria-label="虛擬電表名稱"
                placeholder="名稱，例如：空調"
                value={item.name}
                onChange={(event) =>
                  edit(item.id, { name: event.target.value })
                }
              />
              <button
                type="button"
                className="danger"
                onClick={() => {
                  setDraft(draft.filter(({ id }) => id !== item.id));
                  setNotice('');
                }}
              >
                刪除
              </button>
            </div>
            <fieldset className="virtual__members">
              <legend>顯示項目</legend>
              {sumItems.map(({ key, label }) => {
                const shown = item.items ?? sumItems.map((entry) => entry.key);
                return (
                  <label key={key}>
                    <input
                      type="checkbox"
                      checked={shown.includes(key)}
                      onChange={(event) =>
                        edit(item.id, {
                          items: event.target.checked
                            ? sumItems
                                .map((entry) => entry.key)
                                .filter(
                                  (entry) =>
                                    entry === key || shown.includes(entry),
                                )
                            : shown.filter((entry) => entry !== key),
                        })
                      }
                    />
                    {label}
                  </label>
                );
              })}
            </fieldset>
            <fieldset className="virtual__members">
              <legend>包含的電表（已選 {item.memberIds.length} 顆）</legend>
              {cards.length === 0 && <span>尚未建立實體電表。</span>}
              {cards.map(({ equipment }) => (
                <label key={equipment.id}>
                  <input
                    type="checkbox"
                    checked={item.memberIds.includes(equipment.id)}
                    onChange={(event) =>
                      edit(item.id, {
                        memberIds: event.target.checked
                          ? [...item.memberIds, equipment.id]
                          : item.memberIds.filter((id) => id !== equipment.id),
                      })
                    }
                  />
                  {equipment.name}（{site.floorName(equipment.floorId)}）
                </label>
              ))}
            </fieldset>
          </li>
        ))}
      </ul>
      {blocked && (
        <p className="shedding__warn" role="status">
          「{blocked.name}
          」目前是需量卸載的來源電表，請先在下方改選其他來源再刪除。
        </p>
      )}
      {problems.length > 0 && (
        <ul className="shedding__problems" role="alert">
          {problems.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      )}
      <div className="energy__toolbar">
        <button
          type="button"
          className="primary"
          disabled={!dirty || problems.length > 0 || blocked !== undefined}
          onClick={() => {
            saveVirtualMeters(draft);
            onSaved(draft);
            setNotice('已儲存虛擬電表。');
          }}
        >
          儲存虛擬電表
        </button>
        <button
          type="button"
          disabled={!dirty}
          onClick={() => {
            setDraft(saved);
            setNotice('');
          }}
        >
          還原
        </button>
        <output aria-live="polite">
          {dirty ? '有未儲存的變更。' : notice}
        </output>
      </div>
      {saved.length > 0 && (
        <ul className="energy__cards virtual__cards">
          {saved.map((item) => (
            <li key={item.id}>
              <MeterCardView
                card={virtualCard(item, cards)}
                place={virtualPlace(item)}
                onOpen={() => setOpen(item)}
              />
            </li>
          ))}
        </ul>
      )}
      {open && (
        <MeterHistoryDialog
          kind="electric"
          virtual
          name={open.name}
          place={virtualPlace(open)}
          powerOf={historySource(
            virtualCard(open, cards),
            cards.filter(({ equipment }) =>
              open.memberIds.includes(equipment.id),
            ),
          )}
          onClose={() => setOpen(undefined)}
        />
      )}
    </section>
  );
}
