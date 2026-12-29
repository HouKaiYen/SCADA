import {
  draftProblem,
  type RecordingDraft,
  type RecordingMode,
} from '../model/point-recording';
import {
  formatPeriod,
  maxPeriodSec,
  minPeriodSec,
} from '../model/history-sampling';
import './history-sampling.css';

/** 選擇記錄方式與對應的時間、門檻；點位設定、清單每一列與一起設成共用。 */
export function RecordingFields({
  draft,
  unit,
  name = '',
  onChange,
}: {
  draft: RecordingDraft;
  /** 門檻的單位；多個點位一起設定時為「各點位的單位」 */
  unit: string;
  /** 同一頁有多組時，用來分辨是哪個點位的欄位 */
  name?: string;
  onChange: (next: RecordingDraft) => void;
}) {
  const problem = draftProblem(draft);
  const label = (text: string) => `${name} ${text}`.trim();
  return (
    <>
      <div className="history-fields__row">
        <select
          aria-label={label('記錄方式')}
          value={draft.mode}
          onChange={(event) =>
            onChange({ ...draft, mode: event.target.value as RecordingMode })
          }
        >
          <option value="none">不記錄（只看目前值）</option>
          <option value="period">固定時間記錄</option>
          <option value="change">有變動就記錄</option>
          <option value="both">固定時間＋有變動都記錄</option>
        </select>
        {(draft.mode === 'period' || draft.mode === 'both') && (
          <label className="history-fields__row">
            每
            <input
              type="number"
              aria-label={label('記錄間隔（秒）')}
              min={minPeriodSec}
              max={maxPeriodSec}
              step={1}
              value={draft.period}
              onChange={(event) =>
                onChange({ ...draft, period: event.target.value })
              }
            />
            秒{!problem && `（${formatPeriod(Number(draft.period))}）`}
          </label>
        )}
        {(draft.mode === 'change' || draft.mode === 'both') && (
          <label className="history-fields__row">
            變動超過
            <input
              type="number"
              aria-label={label('變動門檻')}
              min={0}
              step="any"
              value={draft.change}
              onChange={(event) =>
                onChange({ ...draft, change: event.target.value })
              }
            />
            {unit && `${unit}，`}0 為只要變了就記錄
          </label>
        )}
      </div>
      {problem && (
        <p className="history-fields__error" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
