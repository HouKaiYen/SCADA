import { useState } from 'react';
import { subsystems } from '@/features/subsystems';
import { problemText } from '../api/use-sync-status';
import { useRecordingDrafts } from '../hooks/use-recording-drafts';
import type { EquipmentData } from '../model/equipment';
import { heavyDailyRows } from '../model/history-sampling';
import {
  draftProblem,
  historyOf,
  recordablePoints,
  recordingDraft,
  recordingRows,
} from '../model/point-recording';
import { RecordingFields } from './RecordingFields';
import './history-sampling.css';

/** 一次列出的點位上限；其餘以篩選縮小範圍，全選仍包含所有篩選結果。 */
const shownLimit = 200;

/** 溫度、壓力等一般數值要不要記錄歷史：每列各自選擇，一次儲存。 */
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
  const [fill, setFill] = useState(() => recordingDraft({ periodSec: 60 }));

  const equipment = new Map(data.equipment.map((item) => [item.id, item]));
  const points = recordablePoints(data);
  const drafts = useRecordingDrafts(data, points, onChange);
  const { changed, problems } = drafts;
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
  const listed = filtered.slice(0, shownLimit);
  // 只填入看得到的篩選結果，避免改到已經篩選掉的點位
  const chosen = filtered.filter(({ id }) => selected.has(id));
  const unlisted = changed.filter((point) => !listed.includes(point)).length;
  const rows = recordingRows(
    points.map((point) => {
      const draft = drafts.draftOf(point);
      return {
        history: draftProblem(draft) ? point.history : historyOf(draft),
      };
    }),
  );

  function toggle(ids: readonly string[], checked: boolean) {
    const next = new Set(selected);
    for (const id of ids)
      if (checked) next.add(id);
      else next.delete(id);
    setSelected(next);
  }

  return (
    <section className="panel sampling-panel">
      <h2>其他數值要不要記錄</h2>
      <div className="sampling-panel__body">
        <p className="hint">
          溫度、壓力等數值預設不記錄，只顯示目前值。每個點位可以各自選擇，改完按儲存。開關、故障等狀態一定會在改變時記錄，不必設定。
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
                className="recording-search"
                type="search"
                aria-label="搜尋設備或點位"
                placeholder="搜尋設備或點位"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
            </div>
            {chosen.length > 0 && (
              <div
                className="recording-fill"
                role="group"
                aria-label="一起設成"
              >
                <span>一起設成</span>
                <RecordingFields
                  draft={fill}
                  unit="（各點位的單位）"
                  name="一起設成"
                  onChange={setFill}
                />
                <button
                  type="button"
                  disabled={!!draftProblem(fill)}
                  onClick={() => {
                    drafts.edit(
                      chosen.map(({ id }) => id),
                      fill,
                    );
                    setSelected(new Set());
                  }}
                >
                  填入勾選的 {chosen.length} 個
                </button>
              </div>
            )}
            <div className="recording-list list-scroll">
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
                    <th>記錄方式</th>
                  </tr>
                </thead>
                <tbody>
                  {listed.map((point) => {
                    const owner = equipment.get(point.equipmentId)?.name ?? '';
                    const name = `${owner} ${point.pointName}`;
                    const isChanged = drafts.isChanged(point);
                    return (
                      <tr key={point.id} data-changed={isChanged || undefined}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={name}
                            checked={selected.has(point.id)}
                            onChange={(event) =>
                              toggle([point.id], event.target.checked)
                            }
                          />
                        </td>
                        <td>{owner}</td>
                        <td>
                          {point.pointName}{' '}
                          {isChanged && (
                            <span className="recording-list__changed">
                              未儲存
                            </span>
                          )}
                        </td>
                        <td>
                          <RecordingFields
                            draft={drafts.draftOf(point)}
                            unit={point.unit}
                            name={name}
                            onChange={(next) => drafts.edit([point.id], next)}
                          />
                        </td>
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
            <div className="sampling-panel__actions">
              <button
                type="button"
                className="primary"
                disabled={changed.length === 0 || drafts.invalid}
                onClick={drafts.save}
              >
                儲存{changed.length > 0 && ` ${changed.length} 個點位`}
              </button>
              {changed.length > 0 && (
                <button type="button" onClick={drafts.cancel}>
                  取消變更
                </button>
              )}
              {unlisted > 0 && (
                <span className="hint">
                  其中 {unlisted} 個不在目前清單中，也會一起儲存。
                </span>
              )}
              {drafts.notice && <output>{drafts.notice}</output>}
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
