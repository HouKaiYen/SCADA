import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { seriesColor, TrendChart, type TrendSeries } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { meterHistoryQuery } from '../api/meter-history';
import type { MeterKind } from '@/features/equipment';
import {
  defaultMeasure,
  formatHistoryTime,
  historyMeasures,
  historyRanges,
  type HistoryRange,
  type MeasureKey,
} from '../model/meter-history';
import './meter-history.css';

/**
 * 點電表卡片後彈出的歷史趨勢。
 * 時間範圍用下拉選單選擇，在圖上縮放或平移後變成「自訂」；
 * 可勾選多個數據同時顯示，單位不同的數據自動分成上下圖層。
 */
export function MeterHistoryDialog({
  kind,
  id,
  virtual = false,
  name,
  place,
  onClose,
}: {
  kind: MeterKind;
  /** 設備或虛擬電表的識別碼 */
  id: string;
  /** 虛擬電表只能顯示可相加的功率與用電量 */
  virtual?: boolean;
  name: string;
  place: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [range, setRange] = useState<HistoryRange>('day');
  const [custom, setCustom] = useState(false);
  // 重新選同一個範圍時也要還原圖表
  const [token, setToken] = useState(0);
  const measures = useMemo(
    () => historyMeasures(kind, virtual),
    [kind, virtual],
  );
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

  // 即時更新：每隔一段時間重新讀取，圖表保留你的縮放與平移
  const [paused, setPaused] = useState(false);
  const history = useQuery(
    meterHistoryQuery(
      { id, virtual },
      range,
      measures.map(({ key }) => key).filter((key) => selected.includes(key)),
      paused,
    ),
  );
  // 換範圍時不把前一個範圍的資料當成新範圍顯示
  const loaded = history.data?.range === range ? history.data : undefined;
  const series = useMemo<TrendSeries[]>(
    () =>
      measures
        .map((measure, index) => ({ measure, index }))
        .filter(({ measure }) => selected.includes(measure.key))
        .flatMap(({ measure, index }) => {
          const points = loaded?.series[measure.key];
          return points ? [{ measure, index, points }] : [];
        })
        .map(({ measure, index, points }) => ({
          id: measure.key,
          label: measure.label,
          unit: measure.unit,
          digits: measure.digits,
          form: measure.form,
          colorIndex: index,
          points,
        })),
    [measures, selected, loaded],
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
            {place && <small>{place}</small>}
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
        {series.length > 0 ? (
          <>
            {series.every(({ points }) =>
              points.every(({ value }) => value === null),
            ) && <p className="hint">這段時間沒有保存的資料。</p>}
            <TrendChart
              key={`${range}-${token}`}
              series={series}
              height={height}
              formatTime={(time) => formatHistoryTime(range, time)}
              onCustomChange={setCustom}
              live={{
                updatedAt: history.dataUpdatedAt,
                paused,
                onTogglePause: () => setPaused(!paused),
              }}
            />
          </>
        ) : history.isError ? (
          <LoadError
            what="歷史趨勢"
            error={history.error}
            onRetry={() => void history.refetch()}
          />
        ) : (
          <LoadingBlock what="歷史趨勢" minHeight={height} />
        )}
      </div>
    </dialog>
  );
}
