import type { CodeControl } from '@/features/equipment/model/code-control';
import { multiStates } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import { displayValue, isBinary } from '@/features/equipment/model/simulation';
import type { ControlContext } from './control-context';

/** 控制點位旁的實際值。 */
export function ActualValue({
  point,
  context: { points, readings },
}: {
  point: Point;
  context: ControlContext;
}) {
  const feedback = points.find((item) => item.id === point.feedbackPointId);
  if (!feedback)
    return <span className="device-control__feedback">無實際值</span>;
  const value = readings.valueOf(feedback);
  const text = readings.isOffline(feedback)
    ? readings.offlineText(feedback)
    : isBinary(feedback)
      ? String(Number(value) === 1 ? 1 : 0)
      : displayValue(feedback, value);
  return <span className="device-control__feedback">實際值：{text}</span>;
}

/** 代碼控制的實際值：多狀態比對代碼，數位比對開或關。 */
export function CodeFeedback({
  point,
  control,
  command,
  context: { points, readings },
}: {
  point: Point;
  control: CodeControl;
  command: string;
  context: ControlContext;
}) {
  const feedback = points.find((item) => item.id === point.feedbackPointId);
  if (!feedback)
    return <span className="device-control__feedback">無實際值</span>;
  const value = readings.valueOf(feedback);
  if (readings.isOffline(feedback))
    return (
      <span className="device-control__feedback">
        實際值：{readings.offlineText(feedback)}
      </span>
    );
  const text = displayValue(feedback, value);
  const match = multiStates(feedback)
    ? String(value) === command
    : isBinary(feedback) && control.kind === 'switch'
      ? (Number(value) === 1) === (command === control.on.code)
      : undefined;
  return (
    <span
      className="device-control__feedback"
      data-status={
        match === undefined ? undefined : match ? 'match' : 'mismatch'
      }
    >
      實際值：{text}
      {match === undefined ? '' : match ? ' ✓' : ' 不符'}
    </span>
  );
}
