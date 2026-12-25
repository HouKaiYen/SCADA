import { useState } from 'react';
import { ConflictError, saveFailure } from '@/shared/api';
import { liveReadings, loadEquipmentData } from '@/features/equipment';
import { saveVirtualMeters } from '../api/energy-store';
import { historySource } from '../model/history-source';
import { loadLoadShedding } from '../model/load-shedding';
import { EnergyMeterCard } from './EnergyMeterCard';
import { MeterHistoryDialog } from './MeterHistoryDialog';
import { meterCards } from '../model/meters';
import {
  sumItems,
  virtualCard,
  virtualEquipmentId,
  virtualPlace,
  virtualProblems,
  sameVirtual,
  type SavedVirtualMeter,
  type VirtualMeter,
} from '../model/virtual-meter';

/** 電表頁：把數顆實體電表加總成虛擬電表（空調、動力、插座、電梯、全部…）。 */
export function VirtualMeterSettings({
  saved,
  onReload,
}: {
  saved: readonly SavedVirtualMeter[];
  /** 儲存後重新讀取；失敗時也重新讀取，取得最新的修訂號 */
  onReload: () => Promise<unknown>;
}) {
  const [data] = useState(loadEquipmentData);
  // 尚未儲存的內容；沒有修改時跟著伺服器
  const [edited, setDraft] = useState<readonly VirtualMeter[]>();
  const draft = edited ?? saved;
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<VirtualMeter>();

  const cards = meterCards(data, liveReadings, 'electric');
  const physicalIds = cards.map(({ equipment }) => equipment.id);
  const problems = virtualProblems(draft, physicalIds);
  const dirty =
    draft.length !== saved.length ||
    draft.some((item, index) => !sameVirtual(item, saved[index]!));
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

  async function save() {
    setSaving(true);
    setProblem('');
    let keep = false;
    try {
      await saveVirtualMeters(saved, draft);
      setNotice('已儲存虛擬電表。');
    } catch (error) {
      setProblem(saveFailure(error));
      // 他人已修改時改顯示最新內容；其他原因保留輸入，修正後可再儲存
      keep = !(error instanceof ConflictError) || error.code === 'nameTaken';
    }
    await onReload();
    if (!keep) setDraft(undefined);
    setSaving(false);
  }

  return (
    <section className="panel virtual" aria-label="虛擬電表">
      <div className="shedding__head">
        <h2>虛擬電表</h2>
        <button
          type="button"
          onClick={() => {
            setDraft([
              ...draft,
              {
                id: crypto.randomUUID(),
                name: '',
                memberIds: [],
              },
            ]);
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
                  {equipment.name}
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
      {problem && (
        <p className="shedding__warn" role="alert">
          {problem}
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
          disabled={
            !dirty || saving || problems.length > 0 || blocked !== undefined
          }
          onClick={() => {
            void save();
          }}
        >
          儲存虛擬電表
        </button>
        <button
          type="button"
          disabled={!dirty}
          onClick={() => {
            setDraft(undefined);
            setNotice('');
            setProblem('');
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
              <EnergyMeterCard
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
