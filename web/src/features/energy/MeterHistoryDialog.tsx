import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveNow } from '../../shared/charts/use-live-now';
import {
  TrendChart,
  type TrendPoint,
  type TrendSeries,
} from '../../shared/charts/TrendChart';
import type { MeterKind } from '../io/io';
import {
  defaultMeasure,
  formatHistoryTime,
  historyMeasures,
  historyRanges,
  measureSeries,
  type HistoryRange,
  type MeasureKey,
} from './meter-history';
import { seriesColor } from '../../shared/charts/chart-theme';
import './meter-history.css';

/**
 * 點電表卡片後彈出的歷史趨勢。
 * 時間範圍用下拉選單選擇，在圖上縮放或平移後變成「自訂」；
 * 可勾選多個數據同時顯示，單位不同的數據自動分成上下圖層。
 */
export function MeterHistoryDialog({
  kind,
  virtual = false,
  name,
  place,
  powerOf,
  onClose,
}: {
  kind: MeterKind;
  /** 虛擬電表只能顯示可相加的功率與用電量 */
  virtual?: boolean;
  name: string;
  place: string;
  /** 取得指定區間、截至 now 的基準功率（水表為流量）序列 */
  powerOf: (range: HistoryRange, now: number) => TrendPoint[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<HistoryRange>('day');
  const [custom, setCustom] = useState(false);
  // 重新選同一個範圍時也要還原圖表
  const [token, setToken] = useState(0);
  const measures = historyMeasures(kind, virtual);
  const [selected, setSelected] = useState<readonly MeasureKey[]>([
    defaultMeasure(kind),
  ]);
  // 圖表高度依視窗大小決定
  const [height] = useState(() =>
    Math.max(Math.round(window.innerHeight * 0.52), 320),
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  // 即時更新：每隔一段時間重新取得資料，圖表保留你的縮放與平移
  const live = useLiveNow();
  const base = useMemo(
    () => powerOf(range, live.now),
    [powerOf, range, live.now],
  );
  const series = useMemo<TrendSeries[]>(
    () =>
      measures
        .map((measure, index) => ({ measure, index }))
        .filter(({ measure }) => selected.includes(measure.key))
        .map(({ measure, index }) => ({
          id: measure.key,
          label: measure.label,
          unit: measure.unit,
          digits: measure.digits,
          form: measure.form,
          colorIndex: index,
          points: measureSeries(measure.key, base, name, range, live.now),
        })),
    [measures, selected, base, name, range, live.now],
  );

  return (
    <dialog
      ref={dialog}
      className="history-dialog"
      aria-labelledby="history-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="history-dialog__body">
        <header>
          <div>
            <h3 id="history-title">{name} 歷史趨勢</h3>
            <small>{place && `${place} · `}目前為示範數據</small>
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>
            關閉
          </button>
        </header>
        <div className="history-dialog__filters">
          <label>
            時間範圍
            <select
              value={custom ? 'custom' : range}
              onChange={(event) => {
                setRange(event.target.value as HistoryRange);
                setCustom(false);
                setToken(token + 1);
              }}
            >
              {historyRanges.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
              {/* 縮放或平移後才出現；選預設範圍即還原 */}
              {custom && <option value="custom">自訂</option>}
            </select>
          </label>
          <fieldset className="history-dialog__measures">
            <legend>顯示數據</legend>
            {measures.map((measure, index) => {
              const on = selected.includes(measure.key);
              return (
                <label key={measure.key}>
                  <input
                    type="checkbox"
                    checked={on}
                    // 至少保留一項
                    disabled={on && selected.length === 1}
                    onChange={() =>
                      setSelected(
                        on
                          ? selected.filter((key) => key !== measure.key)
                          : [...selected, measure.key],
                      )
                    }
                  />
                  <span
                    className="history-dialog__key"
                    style={{ background: seriesColor(index) }}
                    aria-hidden="true"
                  />
                  {measure.label}
                  {measure.unit && <small>（{measure.unit}）</small>}
                </label>
              );
            })}
          </fieldset>
        </div>
        <TrendChart
          key={`${range}-${token}`}
          series={series}
          height={height}
          formatTime={(time) => formatHistoryTime(range, time)}
          onCustomChange={setCustom}
          live={{
            updatedAt: live.now,
            paused: live.paused,
            onTogglePause: live.togglePause,
          }}
        />
      </div>
    </dialog>
  );
}
