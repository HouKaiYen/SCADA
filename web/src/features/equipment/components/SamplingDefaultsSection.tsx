import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ConflictError, saveFailure } from '@/shared/api';
import { LoadError, LoadingBlock } from '@/shared/ui';
import type { Point } from '../model/equipment';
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
import {
  samplingDefaultsQuery,
  saveSamplingDefaults,
  type SavedSamplingDefaults,
} from '../api/sampling-defaults';
import './history-sampling.css';

/** 案場預設的歷史儲存週期；點位未自訂時沿用，並顯示預估資料量。 */
export function SamplingDefaultsSection({
  points,
}: {
  points: readonly Point[];
}) {
  const saved = useQuery(samplingDefaultsQuery);
  if (saved.data) return <Editor points={points} saved={saved.data} />;
  return saved.isError ? (
    <LoadError
      what="歷史儲存預設"
      error={saved.error}
      onRetry={() => void saved.refetch()}
    />
  ) : (
    <LoadingBlock what="歷史儲存預設" minHeight={40} />
  );
}

function Editor({
  points,
  saved,
}: {
  points: readonly Point[];
  saved: SavedSamplingDefaults;
}) {
  const client = useQueryClient();
  // 尚未儲存的輸入；沒有修改時跟著伺服器
  const [edited, setEdited] = useState<{ period?: string; change?: string }>(
    {},
  );
  const period = edited.period ?? String(saved.periodSec);
  const change = edited.change ?? String(saved.changeBy);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);
  const input = (patch: typeof edited) => {
    setEdited({ ...edited, ...patch });
    setNotice('');
    setProblem('');
  };
  const periodError = periodProblem(Number(period));
  const changeError = changeProblem(Number(change));
  const draft: SamplingDefaults = {
    periodSec: Number(period),
    changeBy: Number(change),
  };
  const valid = periodError === undefined && changeError === undefined;
  const dirty =
    draft.periodSec !== saved.periodSec || draft.changeBy !== saved.changeBy;

  async function save() {
    setSaving(true);
    let keep = false;
    try {
      await saveSamplingDefaults({ ...draft, revision: saved.revision });
      setNotice('已儲存案場預設。');
    } catch (error) {
      setProblem(saveFailure(error));
      // 他人已修改時改顯示最新內容；其他原因保留輸入，修正後可再儲存
      keep = !(error instanceof ConflictError);
    }
    await client.invalidateQueries(samplingDefaultsQuery);
    if (!keep) setEdited({});
    setSaving(false);
  }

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
              input({ period: event.target.value });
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
              input({ change: event.target.value });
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
            disabled={!valid || !dirty || saving}
            onClick={() => void save()}
          >
            儲存預設
          </button>
          <button
            type="button"
            disabled={!dirty}
            onClick={() => {
              setEdited({});
              setNotice('');
              setProblem('');
            }}
          >
            還原
          </button>
          {problem && <p role="alert">{problem}</p>}
          <output aria-live="polite">
            {dirty ? '有未儲存的變更。' : notice}
          </output>
        </div>
      </div>
    </details>
  );
}
