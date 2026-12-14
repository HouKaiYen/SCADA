import type { TrendPoint } from '../../shared/charts/TrendChart';
import { activeStages, type LoadShedding } from './load-shedding';
import { liveFactor, seeded } from './meter-history';

export type ShedEvent = {
  readonly time: number;
  readonly kind: '卸載' | '復歸';
  /** 1 起算的階段編號 */
  readonly stage: number;
  /** 當時的實際需量（未扣除卸載量） */
  readonly demand: number;
};

export type ShedRun = {
  readonly events: readonly ShedEvent[];
  /** 各時間點卸載後的實際需量（實際需量 − 已卸載階段的預估卸載量） */
  readonly effective: readonly TrendPoint[];
  /** 結束時已卸載的階段數 */
  readonly shed: number;
};

/**
 * 以需量序列重播卸載與復歸（預覽用示範；正式版由服務依實際需量執行）。
 *
 * - 有效需量＝實際需量 − 已卸載階段的預估卸載量。
 * - 有效需量超過門檻時計時，滿延遲就卸載下一階段，之後重新計時；
 *   有效需量回到門檻以下就停止，不再卸載更多階段。
 * - 復歸時依相反順序逐階段進行：有效需量加回該階段後仍低於復歸值，
 *   且持續滿復歸延遲，才復歸，避免復歸後馬上又超過門檻。
 */
export function simulateShedding(
  config: LoadShedding,
  demand: readonly TrendPoint[],
): ShedRun {
  const stages = activeStages(config);
  const events: ShedEvent[] = [];
  const effectiveSeries: TrendPoint[] = [];
  let shed = 0;
  let aboveSince: number | undefined;
  let belowSince: number | undefined;

  const reducedBy = (count: number) =>
    stages
      .slice(0, count)
      .reduce((sum, { estimatedKw }) => sum + estimatedKw, 0);

  for (const { time, value } of demand) {
    const effective = value - reducedBy(shed);

    if (effective > config.threshold) {
      belowSince = undefined;
      aboveSince ??= time;
      if (shed < stages.length && time - aboveSince >= config.delaySec * 1000) {
        shed += 1;
        events.push({ time, kind: '卸載', stage: shed, demand: value });
        aboveSince = time;
      }
      effectiveSeries.push({ time, value: value - reducedBy(shed) });
      continue;
    }
    // 已回到門檻以下：目標達成，停止卸載
    aboveSince = undefined;

    if (shed > 0) {
      const back = effective + stages[shed - 1].estimatedKw;
      if (back < config.restoreBelow) {
        belowSince ??= time;
        if (time - belowSince >= config.restoreDelaySec * 1000) {
          events.push({ time, kind: '復歸', stage: shed, demand: value });
          shed -= 1;
          belowSince = time;
        }
      } else {
        belowSince = undefined;
      }
    }
    effectiveSeries.push({ time, value: value - reducedBy(shed) });
  }
  return { events, effective: effectiveSeries, shed };
}

/**
 * 預覽用的示範需量：每 5 分鐘一筆、近 24 小時，日間偏高並偶爾衝過門檻。
 * 現在不在 5 分鐘刻度上時，另外加一筆「現在」的即時值，讓圖表隨時間更新。
 */
export function demoDemand(
  seed: string,
  peakKw: number,
  now: number,
  stepMinutes = 5,
  count = 288,
): TrendPoint[] {
  const random = seeded(`${seed}/demand`);
  const step = stepMinutes * 60_000;
  const end = Math.floor(now / step) * step;
  const shape = (time: number) => {
    const date = new Date(time);
    const hour = date.getHours() + date.getMinutes() / 60;
    const daily = 0.5 + 0.5 * Math.sin(((hour - 9) / 24) * Math.PI * 2);
    return peakKw * (0.55 + 0.5 * daily);
  };
  const points = Array.from({ length: count }, (_, index) => {
    const time = end - (count - 1 - index) * step;
    const value = shape(time) * (0.97 + random() * 0.06);
    return { time, value: Math.round(value * 10) / 10 };
  });
  if (now > end)
    points.push({
      time: now,
      value: Math.round(shape(now) * liveFactor(now, peakKw) * 10) / 10,
    });
  return points;
}
