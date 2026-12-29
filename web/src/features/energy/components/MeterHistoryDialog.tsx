import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  seriesColor,
  TrendChart,
  type Range,
  type TrendSeries,
} from '@/shared/charts';
import { Dialog, LoadError, LoadingBlock, KeepContent } from '@/shared/ui';
import { meterHistoryQuery, olderHistoryQuery } from '../api/meter-history';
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
import {
  mergeOlder,
  olderWindow,
  type OlderWindow,
} from '../model/older-history';
import './meter-history.css';

/** 拖曳或縮放停下多久後才補讀（毫秒） */
const settleMs = 200;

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
  const activeMeasures = measures
    .map(({ key }) => key)
    .filter((key) => selected.includes(key));
  const history = useQuery(
    meterHistoryQuery({ id, virtual }, range, activeMeasures, paused, step),
  );
  // 換範圍時不把前一個範圍的資料當成新範圍顯示
  const loaded = history.data?.range === range ? history.data : undefined;
  const changingInterval =
    history.isPlaceholderData && loaded?.requestedStep !== step;
  const refreshSec = loaded?.refreshSec;
  const useAuto =
    step === undefined || (refreshSec !== undefined && step < refreshSec);
  // 往回平移或縮小超出已讀取的資料時補讀更早的時段
  const [view, setView] = useState<Range>();
  const [olderRange, setOlderRange] = useState<OlderWindow>();
  const first = loaded?.series[activeMeasures[0]]?.[0]?.time;
  const mainStep = loaded?.step;
  useEffect(() => {
    if (!view || first === undefined || mainStep === undefined) return;
    const timer = setTimeout(
      () =>
        setOlderRange((current) =>
          olderWindow(view, { first, step: mainStep }, Date.now(), current),
        ),
      settleMs,
    );
    return () => clearTimeout(timer);
  }, [view, first, mainStep]);
  const changeView = (next: Range | undefined) => {
    setView(next);
    if (!next) setOlderRange(undefined);
  };
  const olderHistory = useQuery(
    olderHistoryQuery({ id, virtual }, olderRange, activeMeasures, paused),
  );
  const older = olderRange && olderHistory.data;
  const shownStep = older?.window.step ?? loaded?.step;
  const coarser = shownStep !== loaded?.step;
  const actualStep =
    (useAuto || coarser) && !history.isPlaceholderData ? shownStep : undefined;
  const series = useMemo<TrendSeries[]>(
    () =>
      measures
        .map((measure, index) => ({ measure, index }))
        .filter(({ measure }) => selected.includes(measure.key))
        .flatMap(({ measure, index }) => {
          const current = loaded?.series[measure.key];
          const past = older?.series[measure.key];
          const points =
            current && past ? mergeOlder(past, current, older.window) : current;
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
    [measures, selected, loaded, older],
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
              changeView(undefined);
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
            value={useAuto || coarser ? 'auto' : step}
            onChange={(event) => {
              const value = event.target.value;
              setStep(value === 'auto' ? undefined : Number(value));
              setCustom(false);
              changeView(undefined);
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
            {olderRange && olderHistory.isError && (
              <p className="hint" role="alert">
                更早的資料讀取失敗。{' '}
                <button
                  type="button"
                  onClick={() => void olderHistory.refetch()}
                >
                  重試
                </button>
              </p>
            )}
            <TrendChart
              key={`${range}-${token}`}
              series={series}
              height={height}
              timeStep={shownStep ? shownStep * 1000 : undefined}
              historyNavigation
              formatTime={(time) =>
                // 往回查看可能跨日，一律帶日期
                formatHistoryTime(older ? 'week' : range, time, shownStep)
              }
              onCustomChange={setCustom}
              onRangeChange={changeView}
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
