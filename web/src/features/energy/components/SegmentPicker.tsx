import { seriesColor } from '@/shared/charts';
import { RemoveButton } from '@/shared/ui';
import { DateField } from '@/shared/date-fields';
import {
  dayCount,
  maxSegments,
  presets,
  segmentProblem,
  shifted,
  shiftNames,
  type Segment,
  type Shift,
} from '../model/range-comparison';

/** 一鍵選常用組合，或自選 2 到 4 段日期；第一段為主要區間，可一鍵加入前一段、上個月或去年同期。 */
export function SegmentPicker({
  segments,
  today,
  onChange,
}: {
  segments: readonly Segment[];
  today: string;
  onChange: (segments: readonly Segment[]) => void;
}) {
  const base = segments[0]!;
  const full = segments.length >= maxSegments;
  const add = (dates: { from: string; to: string }) =>
    onChange([
      ...segments,
      { id: Math.max(...segments.map(({ id }) => id)) + 1, ...dates },
    ]);
  const same = (dates: readonly Segment[]) =>
    dates.length === segments.length &&
    dates.every(
      ({ from, to }, index) =>
        from === segments[index]!.from && to === segments[index]!.to,
    );
  return (
    <section className="ranges__segments" aria-label="比較區間">
      <h3>比較區間</h3>
      <div className="ranges__presets" role="group" aria-label="常用比較">
        {presets(today).map((preset) => (
          <button
            key={preset.key}
            type="button"
            aria-pressed={same(preset.segments)}
            onClick={() => onChange(preset.segments)}
          >
            {preset.label}
          </button>
        ))}
      </div>
      {segments.map((segment, index) => {
        const problem = segmentProblem(segment, today);
        const name = `第 ${index + 1} 段`;
        const patch = (dates: Partial<Segment>) =>
          onChange(
            segments.map((item) =>
              item.id === segment.id ? { ...item, ...dates } : item,
            ),
          );
        return (
          <div key={segment.id} className="ranges__segment">
            <span
              className="analysis__swatch"
              style={{ background: seriesColor(index) }}
            />
            <strong>{name}</strong>
            {problem ? (
              <span className="field-error" role="alert">
                {problem}
              </span>
            ) : (
              <span>
                {dayCount(segment)} 天{index === 0 && '，跟下面各段比'}
              </span>
            )}
            {index > 0 && (
              <RemoveButton
                label={`移除${name}`}
                onClick={() =>
                  onChange(segments.filter(({ id }) => id !== segment.id))
                }
              />
            )}
            <span className="ranges__dates">
              <DateField
                aria-label={`${name}開始日期`}
                value={segment.from}
                max={today}
                onChange={(value) => patch({ from: value })}
              />
              ～
              <DateField
                aria-label={`${name}結束日期`}
                value={segment.to}
                max={today}
                onChange={(value) => patch({ to: value })}
              />
            </span>
          </div>
        );
      })}
      <div className="ranges__presets" role="group" aria-label="加入比較">
        {(Object.keys(shiftNames) as Shift[]).map((shift) => (
          <button
            key={shift}
            type="button"
            disabled={full || !!segmentProblem(base, today)}
            onClick={() => add(shifted(base, shift))}
          >
            ＋ {shiftNames[shift]}
          </button>
        ))}
        <button
          type="button"
          disabled={full}
          onClick={() => add({ from: base.from, to: base.to })}
        >
          ＋ 自選日期
        </button>
      </div>
      {full && <small>最多比較 {maxSegments} 段</small>}
    </section>
  );
}
