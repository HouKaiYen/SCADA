import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type {
  EquipmentData,
  Point,
  PointHistory,
} from '@/features/equipment/model/equipment';
import {
  changeProblem,
  cleanHistory,
  defaultSampling,
  effectiveSampling,
  formatPeriod,
  maxPeriodSec,
  minPeriodSec,
  periodProblem,
} from '@/features/equipment/model/history-sampling';
import { samplingDefaultsQuery } from '@/features/equipment/api/sampling-defaults';
import '../history-sampling.css';

/** 點位的歷史儲存：沿用案場預設，或自訂儲存週期與數值變化門檻。 */
export function PointHistoryFields({
  point,
  data,
  onChange,
}: {
  point: Point;
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
}) {
  const defaults = useQuery(samplingDefaultsQuery).data ?? defaultSampling;
  const current = effectiveSampling(defaults, point.history);
  // 輸入中的文字；通過檢查才寫入點位
  const [period, setPeriod] = useState(String(current.periodSec));
  const [change, setChange] = useState(String(current.changeBy));
  const periodError = current.customPeriod
    ? periodProblem(Number(period))
    : undefined;
  const changeError = current.customChange
    ? changeProblem(Number(change))
    : undefined;

  function save(history: PointHistory) {
    onChange({
      ...data,
      points: data.points.map((item) =>
        item.id === point.id
          ? { ...item, history: cleanHistory(history) }
          : item,
      ),
    });
  }

  return (
    <fieldset className="history-fields">
      <legend>歷史儲存</legend>
      <label className="check-row">
        <input
          type="checkbox"
          checked={current.customPeriod}
          onChange={(event) => {
            if (event.target.checked) {
              setPeriod(String(defaults.periodSec));
              save({ ...point.history, periodSec: defaults.periodSec });
            } else {
              save({ ...point.history, periodSec: undefined });
            }
          }}
        />
        自訂儲存週期
      </label>
      {current.customPeriod ? (
        <div className="history-fields__row">
          <input
            type="number"
            aria-label="儲存週期（秒）"
            min={minPeriodSec}
            max={maxPeriodSec}
            step={1}
            value={period}
            onChange={(event) => {
              setPeriod(event.target.value);
              const value = Number(event.target.value);
              if (periodProblem(value) === undefined)
                save({ ...point.history, periodSec: value });
            }}
          />
          <span>
            秒
            {periodError === undefined &&
              `（每 ${formatPeriod(Number(period))}）`}
          </span>
        </div>
      ) : (
        <p className="hint">
          沿用案場預設：每 {formatPeriod(defaults.periodSec)}。
        </p>
      )}
      {periodError && (
        <p className="history-fields__error" role="alert">
          {periodError}
        </p>
      )}

      <>
        <label className="check-row">
          <input
            type="checkbox"
            checked={current.customChange}
            onChange={(event) => {
              if (event.target.checked) {
                setChange(String(defaults.changeBy));
                save({ ...point.history, changeBy: defaults.changeBy });
              } else {
                save({ ...point.history, changeBy: undefined });
              }
            }}
          />
          自訂變化門檻
        </label>
        {current.customChange ? (
          <div className="history-fields__row">
            <span>數值變化超過</span>
            <input
              type="number"
              aria-label="變化門檻"
              min={0}
              step="any"
              value={change}
              onChange={(event) => {
                setChange(event.target.value);
                const value = Number(event.target.value);
                if (changeProblem(value) === undefined)
                  save({ ...point.history, changeBy: value });
              }}
            />
            <span>
              {point.unit || '（無單位）'}時立即儲存（0 為不依變化儲存）
            </span>
          </div>
        ) : (
          <p className="hint">
            沿用案場預設：
            {defaults.changeBy > 0
              ? `數值變化超過 ${defaults.changeBy} ${point.unit} 時立即儲存`
              : '不依變化儲存'}
            。
          </p>
        )}
        {changeError && (
          <p className="history-fields__error" role="alert">
            {changeError}
          </p>
        )}
      </>
    </fieldset>
  );
}
