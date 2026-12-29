import { ControlButton } from '@/shared/floor-plan';
import { controlPoint } from '@/features/equipment/api/point-control';
import { rangeLabel } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import { ActualValue } from './ControlFeedback';
import type { ControlContext } from './control-context';
import { nameOrUnnamed } from '@/shared/lib';

/** 只送出開的按鈕，顯示已送出次數。 */
export function PulseControl({
  point,
  context,
}: {
  point: Point;
  context: ControlContext;
}) {
  const { data, readings, commands } = context;
  const { pulses, setPulses } = commands;
  const label = nameOrUnnamed(point.pointName);
  const sent = pulses[point.id] ?? 0;
  return (
    <ControlButton
      label={`${label} ${rangeLabel(point, data)}`}
      text={point.onText || '執行'}
      onPress={() => {
        setPulses({ ...pulses, [point.id]: sent + 1 });
        commands.reportFailure(
          point,
          controlPoint(point.id, 1).catch((error: unknown) => {
            setPulses((current) => ({ ...current, [point.id]: sent }));
            throw error;
          }),
        );
      }}
      disabled={readings.isOffline(point)}
    >
      <span
        className="device-control__feedback"
        data-status={sent ? 'match' : 'no-feedback'}
      >
        {sent ? `已送出 ${sent} 次` : '只送出開'}
      </span>
      {point.feedbackPointId && <ActualValue point={point} context={context} />}
    </ControlButton>
  );
}
