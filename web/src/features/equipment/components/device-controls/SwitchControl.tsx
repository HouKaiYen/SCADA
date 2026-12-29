import { Switch } from '@/shared/ui';
import { rangeLabel } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import type { ControlContext } from './control-context';
import { nameOrUnnamed } from '@/shared/lib';

/** 數位點位的開關，附實際值是否相符。 */
export function SwitchControl({
  point,
  context,
}: {
  point: Point;
  context: ControlContext;
}) {
  const { data, points, readings, commands } = context;
  const command = commands.isSwitchedOn(point);
  const feedback = points.find((item) => item.id === point.feedbackPointId);
  const label = nameOrUnnamed(point.pointName);
  const control = (
    <>
      <strong className="device-control__name">{label}</strong>
      <Switch
        label={`${label} ${rangeLabel(point, data)}`}
        on={command}
        onToggle={() => commands.sendSwitch(point, !command)}
        onText={point.onText || '開啟'}
        offText={point.offText || '關閉'}
        disabled={context.readings.isOffline(point)}
      />
    </>
  );
  if (!feedback)
    return (
      <div className="device-control">
        {control}
        <span className="device-control__feedback">無實際值</span>
      </div>
    );
  const feedbackOn = readings.isOn(feedback);
  const match = command === feedbackOn;
  return (
    <div className="device-control">
      {control}
      <span
        className="device-control__feedback"
        data-status={match ? 'match' : 'mismatch'}
      >
        {match
          ? `實際值：${feedbackOn ? 1 : 0} ✓`
          : `實際值：${feedbackOn ? 1 : 0} 不符`}
      </span>
    </div>
  );
}
