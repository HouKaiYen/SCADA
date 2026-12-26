import type { ReactNode } from 'react';

/** 選擇視窗的標題列：左右切換上一個、下一個月份或年份。 */
export function StepHeader({
  unit,
  previous,
  next,
  onStep,
  children,
}: {
  unit: string;
  previous: boolean;
  next: boolean;
  onStep: (step: -1 | 1) => void;
  children: ReactNode;
}) {
  const arrow = (step: -1 | 1, enabled: boolean) => (
    <button
      type="button"
      className="date-popup__arrow"
      aria-label={`${step < 0 ? '上一' : '下一'}${unit}`}
      disabled={!enabled}
      onClick={() => onStep(step)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={step < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );
  return (
    <div className="date-popup__header">
      {arrow(-1, previous)}
      {children}
      {arrow(1, next)}
    </div>
  );
}
