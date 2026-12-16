import { useState } from 'react';
import type { IoPoint } from '../model/equipment';
import {
  changeProblem,
  dailyRows,
  formatPeriod,
  heavyDailyRows,
  maxPeriodSec,
  minPeriodSec,
  periodProblem,
  type SamplingDefaults,
} from '../model/history-sampling';
import { saveSamplingDefaults } from '../api/sampling-defaults-store';
import './history-sampling.css';

/** 案場預設的歷史儲存週期；點位未自訂時沿用，並顯示預估資料量。 */
export function SamplingDefaultsPanel({
  points,
  saved,
  onSaved,
}: {
  points: readonly IoPoint[];
  saved: SamplingDefaults;
  onSaved: (value: SamplingDefaults) => void;
}) {
  const [period, setPeriod] = useState(String(saved.periodSec));
  const [change, setChange] = useState(String(saved.changeBy));
  const [notice, setNotice] = useState('');
  const periodError = periodProblem(Number(period));
  const changeError = changeProblem(Number(change));
  const draft: SamplingDefaults = {
    periodSec: Number(period),
    changeBy: Number(change),
  };
  const valid = periodError === undefined && changeError === undefined;
  const dirty =
    draft.periodSec !== saved.periodSec || draft.changeBy !== saved.changeBy;
  const rows = valid ? dailyRows(points, draft) : undefined;

  return (
    <details className="sampling-panel">
      <summary>
        水電表歷史儲存預設：每 {formatPeriod(saved.periodSec)}
        {saved.changeBy > 0 ? `，變化超過 ${saved.changeBy} 時立即儲存` : ''}
      </summary>
      <div className="sampling-panel__body">
        <label>
          儲存週期
          <input
            type="number"
            min={minPeriodSec}
            max={maxPeriodSec}
            step={1}
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              setNotice('');
            }}
          />
          秒{!periodError && `（每 ${formatPeriod(Number(period))}）`}
        </label>
        <label>
          數值變化門檻
          <input
            type="number"
            min={0}
            step="any"
            value={change}
            onChange={(event) => {
              setChange(event.target.value);
              setNotice('');
            }}
          />
          （各點位的單位；0 為不依變化儲存）
        </label>
        <p className="hint">
          除了固定週期，數值變化超過門檻也會立即存一筆；歷史資料只保存水表與電表；個別點位可在「設備與點位」的點位設定中自訂。資料保存期限之後另外設定。
        </p>
        {periodError && (
          <p className="history-fields__error" role="alert">
            {periodError}
          </p>
        )}
        {changeError && (
          <p className="history-fields__error" role="alert">
            {changeError}
          </p>
        )}
        {rows !== undefined && (
          <p
            className={rows > heavyDailyRows ? 'history-fields__warn' : 'hint'}
            role={rows > heavyDailyRows ? 'status' : undefined}
          >
            目前 {points.length} 個水電表點位，固定週期預估每日約{' '}
            {rows.toLocaleString('en-US')} 筆
            {rows > heavyDailyRows
              ? '，資料量偏大，建議拉長週期或只讓重要點位自訂較短週期。'
              : '。'}
          </p>
        )}
        <div className="sampling-panel__actions">
          <button
            type="button"
            className="primary"
            disabled={!valid || !dirty}
            onClick={() => {
              saveSamplingDefaults(draft);
              onSaved(draft);
              setNotice('已儲存案場預設。');
            }}
          >
            儲存預設
          </button>
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              setPeriod(String(saved.periodSec));
              setChange(String(saved.changeBy));
              setNotice('');
            }}
          >
            還原
          </button>
          <output aria-live="polite">
            {dirty ? '有未儲存的變更。' : notice}
          </output>
        </div>
      </div>
    </details>
  );
}
