import { useEffect, useRef, useState } from 'react';
import { subsystems } from '@/features/subsystems';
import { releaseEditLock } from '../api/edit-locks-source';
import { problemText, useSyncStatus } from '../api/use-sync-status';
import type { EquipmentData } from '../model/equipment';
import { heavyDailyRows } from '../model/history-sampling';
import {
  applyRecording,
  draftProblem,
  historyOf,
  recordablePoints,
  recordingDraft,
  recordingRows,
  recordingText,
} from '../model/point-recording';
import { RecordingFields } from './RecordingFields';
import './history-sampling.css';

/** 一次列出的點位上限；其餘以篩選縮小範圍，全選仍包含所有篩選結果。 */
const shownLimit = 200;

/** 溫度、壓力等一般數值要不要記錄歷史：篩選、勾選多個點位後一次套用。 */
export function PointRecordingSection({
  data,
  onChange,
}: {
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
}) {
  const [subsystemId, setSubsystemId] = useState('');
  const [keyword, setKeyword] = useState('');
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [draft, setDraft] = useState(() => recordingDraft({ periodSec: 60 }));
  const [notice, setNotice] = useState('');
  const { problems, conflict, error, pending } = useSyncStatus();
  // 儲存中或沒存入時不顯示已套用；原因由頁面上方或下方的錯誤說明
  const saved = !pending && !conflict && !error && problems.length === 0;

  // 寫入會登記為編輯中；這一頁不停留在個別設備，存完就釋放，不擋其他人編輯
  const written = useRef<string[]>([]);
  const saving = pending > 0;
  useEffect(() => {
    if (!saving) return;
    return () => {
      // 釋放失敗時登記會自動逾時
      for (const id of written.current.splice(0))
        void releaseEditLock(id).catch(() => undefined);
    };
  }, [saving]);

  const equipment = new Map(data.equipment.map((item) => [item.id, item]));
  const points = recordablePoints(data);
  const used = new Set(
    points.map((point) => equipment.get(point.equipmentId)?.subsystemId),
  );
  const text = keyword.trim().toLowerCase();
  const filtered = points.filter((point) => {
    const owner = equipment.get(point.equipmentId);
    return (
      (!subsystemId || owner?.subsystemId === subsystemId) &&
      `${owner?.name ?? ''} ${point.pointName}`.toLowerCase().includes(text)
    );
  });
  // 只套用到看得到的篩選結果，避免改到已經篩選掉的點位
  const chosen = filtered.filter(({ id }) => selected.has(id));
  const rows = recordingRows(points);

  function toggle(ids: readonly string[], checked: boolean) {
    const next = new Set(selected);
    for (const id of ids)
      if (checked) next.add(id);
      else next.delete(id);
    setSelected(next);
    setNotice('');
  }

  function apply() {
    const history = historyOf(draft);
    written.current = [
      ...new Set(chosen.map(({ equipmentId }) => equipmentId)),
    ];
    onChange(
      applyRecording(data, new Set(chosen.map(({ id }) => id)), history),
    );
    setNotice(
      `已套用到 ${chosen.length} 個點位：${recordingText(history, '')}`,
    );
    setSelected(new Set());
  }

  return (
    <section className="panel sampling-panel">
      <h2>其他數值要不要記錄</h2>
      <div className="sampling-panel__body">
        <p className="hint">
          溫度、壓力等數值預設不記錄，只顯示目前值。勾選點位後選擇記錄方式再套用。開關、故障等狀態一定會在改變時記錄，不必設定。
        </p>
        {points.length === 0 ? (
          <p className="hint">目前沒有可設定的數值點位。</p>
        ) : (
          <>
            <div className="sampling-panel__actions">
              <select
                aria-label="子系統"
                value={subsystemId}
                onChange={(event) => setSubsystemId(event.target.value)}
              >
                <option value="">全部子系統</option>
                {subsystems
                  .filter(({ id }) => used.has(id))
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </select>
              <input
                type="search"
                className="recording-search"
                aria-label="搜尋設備或點位"
                placeholder="搜尋設備或點位"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
            </div>
            <div className="recording-list">
              <table className="address-table">
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="全選篩選結果"
                        checked={
                          chosen.length > 0 && chosen.length === filtered.length
                        }
                        onChange={(event) =>
                          toggle(
                            filtered.map(({ id }) => id),
                            event.target.checked,
                          )
                        }
                      />
                    </th>
                    <th>設備</th>
                    <th>點位</th>
                    <th>目前記錄方式</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.slice(0, shownLimit).map((point) => {
                    const owner = equipment.get(point.equipmentId)?.name ?? '';
                    return (
                      <tr key={point.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`${owner} ${point.pointName}`}
                            checked={selected.has(point.id)}
                            onChange={(event) =>
                              toggle([point.id], event.target.checked)
                            }
                          />
                        </td>
                        <td>{owner}</td>
                        <td>{point.pointName}</td>
                        <td>{recordingText(point.history, point.unit)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {filtered.length === 0 && <p className="hint">沒有符合的點位。</p>}
            {filtered.length > shownLimit && (
              <p className="hint">
                符合 {filtered.length} 個，只列出前 {shownLimit}{' '}
                個；全選會包含全部符合的點位。
              </p>
            )}
            <RecordingFields
              draft={draft}
              unit="（各點位的單位）"
              onChange={(next) => {
                setDraft(next);
                setNotice('');
              }}
            />
            <div className="sampling-panel__actions">
              <button
                type="button"
                className="primary"
                disabled={chosen.length === 0 || !!draftProblem(draft)}
                onClick={apply}
              >
                套用到勾選的 {chosen.length} 個點位
              </button>
              {notice && saved && <output>{notice}</output>}
            </div>
            {problems.length > 0 && (
              <p className="history-fields__error" role="alert">
                伺服器不接受，設定未儲存：
                {problems
                  .map((problem) => {
                    const point = data.points.find(
                      ({ id }) => id === problem.pointId,
                    );
                    return `${point?.pointName ?? '設備'}（${problemText(problem)}）`;
                  })
                  .join('、')}
              </p>
            )}
            <p
              className={
                rows > heavyDailyRows ? 'history-fields__warn' : 'hint'
              }
            >
              固定時間記錄預估每日約 {rows.toLocaleString('en-US')} 筆
              {rows > heavyDailyRows
                ? '，資料量偏大，建議拉長時間或減少點位。'
                : '；依變動記錄的筆數看實際變化，跳動頻繁的數值建議設定門檻。'}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
