import { useId, type ReactNode } from 'react';
import {
  compareOps,
  type CompareOp,
  type ControlTargetCatalog,
} from '../model/control-target';
import { ValueInput } from './ValueInput';

export function CompareFields({
  catalog,
  pointId,
  op,
  value,
  value2,
  againstPoint = false,
  children,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  pointId: string;
  op: CompareOp;
  value: number | null;
  value2?: number | null;
  /** 比較對象為另一個點位：不顯示固定值，也不能選「在範圍內」 */
  againstPoint?: boolean;
  /** 排在比較方式與數值之間的欄位，例如比較對象 */
  children?: ReactNode;
  onChange: (next: {
    op: CompareOp;
    value: number | null;
    value2?: number | null;
  }) => void;
}) {
  const id = useId();
  const point = catalog.point(pointId);
  // 有狀態的點位只能比較等於或不等於
  const ops = point?.states
    ? compareOps.filter((item) => item.op === 'eq' || item.op === 'ne')
    : againstPoint
      ? compareOps.filter((item) => item.op !== 'between')
      : compareOps;
  return (
    <>
      <span className="rule-field">
        <label htmlFor={id}>比較</label>
        <select
          id={id}
          value={op}
          onChange={(event) =>
            onChange({ op: event.target.value as CompareOp, value, value2 })
          }
        >
          {ops.map((item) => (
            <option key={item.op} value={item.op}>
              {item.text}
            </option>
          ))}
        </select>
      </span>
      {children}
      {!againstPoint && (
        <ValueInput
          catalog={catalog}
          pointId={pointId}
          label={op === 'between' ? '下限' : '值'}
          value={value}
          onChange={(next) => onChange({ op, value: next, value2 })}
        />
      )}
      {!againstPoint && op === 'between' && (
        <ValueInput
          catalog={catalog}
          pointId={pointId}
          label="上限"
          value={value2}
          onChange={(next) => onChange({ op, value, value2: next })}
        />
      )}
    </>
  );
}
