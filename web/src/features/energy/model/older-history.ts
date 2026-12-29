import type { TrendSample } from '@/shared/charts';
import { allHistoryIntervals } from './meter-history';

type Range = { readonly min: number; readonly max: number };

/** 目前時間範圍已讀取的資料：第一點的時間與每點涵蓋的秒數。 */
export type LoadedHistory = { readonly first: number; readonly step: number };

/** 要補讀的時段（毫秒）與間隔（秒）。 */
export type OlderWindow = {
  readonly from: number;
  readonly to: number;
  readonly step: number;
  /** 以較長的間隔一路讀到現在，取代目前的資料；否則接在目前的資料前面 */
  readonly live: boolean;
};

/** 伺服器單次最多 2000 點，留餘裕給對齊時多出的區間 */
const maximumPoints = 1800;
/** 伺服器單次最多 400 天 */
const longestSpan = 399 * 86_400_000;
/** 目前的資料會隨時間往前移，多讀一段重疊才不會很快露出空隙 */
const overlapPoints = 300;

function windowAt(
  view: Range,
  { first, step: mainStep }: LoadedHistory,
  now: number,
  step: number,
): OlderWindow {
  const span = view.max - view.min;
  // 接近目前資料時直接讀到重疊處（間隔較長時讀到現在），中間不留空隙
  const joins = view.max + span >= first;
  const live = joins && step !== mainStep;
  const end = live ? now : Math.min(first + overlapPoints * step * 1000, now);
  const to = joins ? end : view.max + span;
  return {
    from: Math.max(view.min - span, to - longestSpan),
    to,
    step,
    live,
  };
}

/**
 * 檢視範圍早於已讀取的資料時要補讀的時段，不需要時為 undefined。
 * 維持目前的間隔；點數過多時改用較長的間隔。目前的時段仍適用時沿用同一個。
 */
export function olderWindow(
  view: Range,
  loaded: LoadedHistory,
  now: number,
  current?: OlderWindow,
): OlderWindow | undefined {
  // 圖表左緣比第一點早半個間隔
  if (view.min >= loaded.first - loaded.step * 500 - 1) return undefined;
  const steps = [
    loaded.step,
    ...allHistoryIntervals.filter((step) => step > loaded.step),
  ];
  const windows = steps.map((step) => windowAt(view, loaded, now, step));
  const next =
    windows.find(
      ({ from, to, step }) => (to - from) / 1000 / step <= maximumPoints,
    ) ?? windows.at(-1)!;
  const covered =
    current?.step === next.step &&
    current.from <= view.min &&
    // 讀到現在的資料會自行更新，不必因時間前進而換時段
    (current.live || current.to >= Math.min(view.max, loaded.first));
  return covered ? current : next;
}

/** 把補讀的資料接上目前的資料；重疊的部分以目前的資料為準。 */
export function mergeOlder(
  older: readonly TrendSample[],
  current: readonly TrendSample[],
  { live }: OlderWindow,
): readonly TrendSample[] {
  if (live) return older;
  const first = current[0]?.time ?? Infinity;
  return [...older.filter(({ time }) => time < first), ...current];
}
