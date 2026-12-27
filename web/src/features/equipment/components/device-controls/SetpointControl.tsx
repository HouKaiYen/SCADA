import { SetpointInput } from '@/shared/floor-plan';
import { liveReadings } from '@/features/equipment/api/equipment-store';
import { rangeLabel } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import { liveValue } from '@/features/equipment/model/simulation';
import { ActualValue } from './ControlFeedback';
import type { ControlContext } from './control-context';
import { nameOrUnnamed } from '@/shared/lib';

const numericReading = (value: number | string | undefined) =>
  value === undefined || value === '' || !Number.isFinite(Number(value))
    ? undefined
    : Number(value);

/** 數值點位的設定值輸入；沒有目前值時只顯示原因。 */
export function SetpointControl({
  point,
  decimals,
  context,
}: {
  point: Point;
  decimals: number;
  context: ControlContext;
}) {
  const { data, readings, commands } = context;
  const label = nameOrUnnamed(point.pointName);
  const code = rangeLabel(point, data);
  const current =
    commands.setpoints.sentValue(point.id) ??
    numericReading(liveValue(point, liveReadings));
  if (current === undefined)
    return (
      <div className="device-control">
        <span className="device-control__feedback">
          {label} {code}：{readings.offlineText(point)}
        </span>
      </div>
    );
  return (
    <SetpointInput
      label={label}
      code={code}
      value={current}
      unit={point.unit}
      step={Number(Math.pow(10, -decimals).toFixed(6)) || 1}
      decimals={decimals}
      onSubmit={(value) => {
        commands.reportFailure(
          point,
          commands.setpoints.send(point.id, value, value),
        );
      }}
    >
      <ActualValue point={point} context={context} />
    </SetpointInput>
  );
}
