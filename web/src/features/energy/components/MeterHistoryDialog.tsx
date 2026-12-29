import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { seriesColor, TrendChart, type TrendSeries } from '@/shared/charts';
import { Dialog, LoadError, LoadingBlock, KeepContent } from '@/shared/ui';
import { meterHistoryQuery } from '../api/meter-history';
import type { MeterKind } from '@/features/equipment';
import {
  defaultMeasure,
  formatHistoryInterval,
  formatHistoryTime,
  historyIntervals,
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
  const [range, setRange] = useState<HistoryRange>('day');
  const [step, setStep] = useState<number>();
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
  // 即時更新：每隔一段時間重新讀取，圖表保留你的縮放與平移
  const [paused, setPaused] = useState(false);
  const history = useQuery(
    meterHistoryQuery(
      { id, virtual },
      range,
      measures.map(({ key }) => key).filter((key) => selected.includes(key)),
      paused,
      step,
    ),
  );
  // 換範圍時不把前一個範圍的資料當成新範圍顯示
  const loaded = history.data?.range === range ? history.data : undefined;
  const changingInterval =
    history.isPlaceholderData && loaded?.requestedStep !== step;
  const refreshSec = loaded?.refreshSec;
  const useAuto =
    step === undefined || (refreshSec !== undefined && step < refreshSec);
  const actualStep =
    useAuto && !history.isPlaceholderData ? loaded?.step : undefined;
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
          connect: measure.form === 'line',
          markers: measure.form === 'line',
          colorIndex: index,
          points,
        })),
    [measures, selected, loaded],
  );

  return (
    <Dialog
      title={
        <>
          {name} 歷史趨勢{place && <small>{place}</small>}
        </>
      }
      width={1280}
      closeButton
      onClose={onClose}
    >
      <div className="history-dialog__filters">
        <label>
          時間範圍
          <select
            value={custom ? 'custom' : range}
            onChange={(event) => {
              setRange(event.target.value as HistoryRange);
              setStep(undefined);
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
        <label>
          資料間隔
          <select
            value={useAuto ? 'auto' : step}
            onChange={(event) => {
              const value = event.target.value;
              setStep(value === 'auto' ? undefined : Number(value));
              setCustom(false);
              setToken(token + 1);
            }}
          >
            <option value="auto">
              {actualStep === undefined
                ? '自動'
                : `自動（${formatHistoryInterval(actualStep)}）`}
            </option>
            {historyIntervals(range).map((seconds) => (
              <option
                key={seconds}
                value={seconds}
                disabled={refreshSec === undefined || seconds < refreshSec}
              >
                {formatHistoryInterval(seconds)}
              </option>
            ))}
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
      <div className="history-dialog__chart" style={{ height: height + 120 }}>
        {changingInterval ? (
          <LoadingBlock what="歷史趨勢" minHeight={height} />
        ) : history.isError && !series.length ? (
          <LoadError
            what="歷史趨勢"
            error={history.error}
            onRetry={() => void history.refetch()}
          />
        ) : (
          <KeepContent
            loading={!series.length}
            placeholder={<LoadingBlock what="歷史趨勢" minHeight={height} />}
          >
            {series.every(({ points }) =>
              points.every(({ value }) => value === null),
            ) && <p className="hint">這段時間沒有保存的資料。</p>}
            <TrendChart
              key={`${range}-${token}`}
              series={series}
              height={height}
              timeStep={loaded?.step ? loaded.step * 1000 : undefined}
              historyNavigation
              formatTime={(time) =>
                formatHistoryTime(range, time, loaded?.step)
              }
              onCustomChange={setCustom}
              live={{
                updatedAt: history.dataUpdatedAt,
                paused,
                onTogglePause: () => setPaused(!paused),
              }}
            />
          </KeepContent>
        )}
      </div>
    </Dialog>
  );
}
