import { useState } from 'react';
import type { MeterKind } from '@/features/equipment';
import type { Subject } from '../model/energy-analysis';
import { MonthCost } from './MonthCost';
import { UsageRanges } from './UsageRanges';
import './range-comparison.css';

const examples = {
  electric: ['總表', '空調', '動力'],
  water: ['總水表', '廁所用水'],
};

/** 區間比較：用量自選幾段日期，費用任選兩個月。 */
export function RangeComparison({
  kind,
  subjects,
}: {
  kind: MeterKind;
  subjects: readonly Subject[];
}) {
  const [now] = useState(() => Date.now());
  const items = subjects.length
    ? subjects
    : examples[kind].map((name) => ({ id: name, name, virtual: false }));
  return (
    <div className="analysis">
      <p className="ranges__sample" role="note">
        <strong>試用畫面：</strong>
        用量是系統產生的範例，不是案場的實際資料；費用以目前設定的費率計算。
      </p>
      <UsageRanges kind={kind} subjects={items} now={now} />
      <MonthCost kind={kind} now={now} />
    </div>
  );
}
