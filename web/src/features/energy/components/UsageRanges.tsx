import { useState } from 'react';
import type { MeterKind } from '@/features/equipment';
import { seriesColor, TrendChart } from '@/shared/charts';
import type { Subject } from '../model/energy-analysis';
import { units } from '../model/energy-analysis';
import {
  change,
  dayText,
  fullDays,
  monthSegment,
  segmentProblem,
  shifted,
  summarize,
  type Segment,
} from '../model/range-comparison';
import { sampleUses } from '../model/range-sample';
import { ChangeText } from './ChangeText';
import { format } from './format-amount';
import { SegmentPicker } from './SegmentPicker';

type Look = 'daily' | 'hourly';
const looks = [
  ['daily', '每天用量'],
  ['hourly', '一天各時段（平均）'],
] as const;
const day = 86_400_000;
/** 各段日期不同，圖上以「第幾天」或「幾點」對齊；從當地午夜起算刻度才會落在整天。 */
const origin = new Date(2000, 0, 1).getTime();
const slash = (text: string) => text.replaceAll('-', '/');

/** 同一個電表或水表，自選幾段日期疊在一起比較用量。 */
export function UsageRanges({
  kind,
  subjects,
  now,
}: {
  kind: MeterKind;
  subjects: readonly Pick<Subject, 'id' | 'name' | 'virtual'>[];
  now: number;
}) {
  const today = dayText(new Date(now));
  const [subject, setSubject] = useState(subjects[0]!.id);
  const [look, setLook] = useState<Look>('daily');
  const [segments, setSegments] = useState<readonly Segment[]>(() => {
    const base = { id: 1, ...monthSegment(today.slice(0, 7), fullDays(today)) };
    return [base, { id: 2, ...shifted(base, 'lastMonth') }];
  });
  const unit = units[kind].amount;
  const rows = segments.flatMap((segment, index) =>
    segmentProblem(segment, today)
      ? []
      : [
          {
            segment,
            index,
            usage: summarize(segment, sampleUses(kind, subject, segment, now)),
          },
        ],
  );
  const base = rows.find(({ index }) => index === 0)?.usage;
  const uneven = new Set(rows.map(({ usage }) => usage.days)).size > 1;

  return (
    <section className="panel ranges" aria-label="用量區間比較">
      <h3>{kind === 'electric' ? '用電' : '用水'}區間比較</h3>
      <label className="analysis__row">
        對象
        <select
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        >
          {subjects.map(({ id, name, virtual }) => (
            <option key={id} value={id}>
              {name}
              {virtual ? '（虛擬）' : ''}
            </option>
          ))}
        </select>
      </label>
      <SegmentPicker segments={segments} today={today} onChange={setSegments} />
      <table className="analysis__table">
        <thead>
          <tr>
            <th>區間</th>
            <th>總用量</th>
            <th>第 1 段總量比它</th>
            <th>平均每天</th>
            <th>第 1 段每天比它</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ segment, index, usage }) => (
            <tr key={segment.id}>
              <td>
                <span
                  className="analysis__swatch ranges__swatch"
                  style={{ background: seriesColor(index) }}
                />
                {slash(segment.from)}～{slash(segment.to)}
                <small>
                  （{usage.days} 天{index === 0 ? '，主要' : ''}）
                </small>
              </td>
              <td>
                {format(usage.total)} {unit}
              </td>
              <td>
                {index === 0 || !base ? (
                  '—'
                ) : (
                  <ChangeText value={change(base.total, usage.total)} />
                )}
              </td>
              <td>
                {format(usage.perDay)} {unit}
              </td>
              <td>
                {index === 0 || !base ? (
                  '—'
                ) : (
                  <ChangeText value={change(base.perDay, usage.perDay)} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {uneven && (
        <p className="analysis__warn">各段天數不同，請以「每天」的增減為準。</p>
      )}
      <div className="analysis__row" role="group" aria-label="圖表內容">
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
          look === 'daily'
            ? `第 ${Math.floor((time - origin) / day) + 1} 天`
            : `${new Date(time).getHours()} 點`
        }
        series={rows.map(({ segment, index, usage }) => ({
          id: String(segment.id),
          label: `${slash(segment.from)}～${slash(segment.to)}`,
          unit,
          digits: 1,
          colorIndex: index,
          points: usage[look].map((value, at) => ({
            time: origin + at * (look === 'daily' ? day : day / 24),
            value,
          })),
        }))}
      />
    </section>
  );
}
