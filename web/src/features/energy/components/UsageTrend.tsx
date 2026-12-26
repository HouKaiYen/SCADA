import { useState } from 'react';
import { TrendChart } from '@/shared/charts';
import type { Subject } from '../model/energy-analysis';
import { segmentText, type LoadedSegment } from '../model/range-comparison';

const looks = [
  ['days', '每天用量'],
  ['hours', '一天各時段（平均）'],
] as const;
const day = 86_400_000;
/** 各段日期不同，圖上以「第幾天」或「幾點」對齊；從當地午夜起算刻度才會落在整天。 */
const origin = new Date(2000, 0, 1).getTime();

/** 選一個表，把各段的每天用量或各時段平均疊在一起看。 */
export function UsageTrend({
  unit,
  selected,
  totalId,
  segments,
}: {
  unit: string;
  selected: readonly Subject[];
  /** 沒有選過時先看總表 */
  totalId: string | null;
  segments: readonly LoadedSegment[];
}) {
  const [chosen, setChosen] = useState<string>();
  const [look, setLook] = useState<'days' | 'hours'>('days');
  const subject =
    selected.find(({ id }) => id === chosen) ??
    selected.find(({ id }) => id === totalId) ??
    selected[0]!;
  return (
    <>
      <div className="analysis__row" role="group" aria-label="走勢內容">
        <label>
          看走勢
          <select
            value={subject.id}
            onChange={(event) => setChosen(event.target.value)}
          >
            {selected.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {looks.map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={look === key}
            onClick={() => setLook(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <TrendChart
        key={look}
        height={300}
        formatTime={(time) =>
          look === 'days'
            ? `第 ${Math.floor((time - origin) / day) + 1} 天`
            : `${new Date(time).getHours()} 點`
        }
        series={segments.map(({ segment, index, usages }) => ({
          id: String(segment.id),
          label: segmentText(segment),
          unit,
          digits: 1,
          colorIndex: index,
          points: (usages.get(subject.id)?.[look] ?? []).map((value, at) => ({
            time: origin + at * (look === 'days' ? day : day / 24),
            value,
          })),
        }))}
      />
    </>
  );
}
