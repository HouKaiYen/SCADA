import { codeControl, isPulse } from '@/features/equipment/model/code-control';
import type { Point } from '@/features/equipment/model/equipment';
import { CodePointControl } from './CodePointControl';
import type { ControlContext } from './control-context';
import { PulseControl } from './PulseControl';
import { SetpointControl } from './SetpointControl';
import { SwitchControl } from './SwitchControl';

/** 依點位型態選擇控制方式。 */
export function PointControl({
  point,
  context,
}: {
  point: Point;
  context: ControlContext;
}) {
  const control = codeControl(point);
  if (control)
    return (
      <CodePointControl point={point} control={control} context={context} />
    );
  if (point.decode.kind === 'number' || point.decode.kind === 'analog')
    return (
      <SetpointControl
        point={point}
        decimals={point.decode.decimals}
        context={context}
      />
    );
  if (isPulse(point)) return <PulseControl point={point} context={context} />;
  return <SwitchControl point={point} context={context} />;
}
