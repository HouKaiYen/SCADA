import { ControlSelect } from '@/shared/floor-plan';
import { Switch } from '@/shared/ui';
import type { CodeControl } from '@/features/equipment/model/code-control';
import { rangeLabel } from '@/features/equipment/model/point-decoding';
import { type Point } from '@/features/equipment/model/equipment';
import { CodeFeedback } from './ControlFeedback';
import type { ControlContext } from './control-context';
import { nameOrUnnamed } from '@/shared/lib';

/** 代碼對照點位：兩個代碼為開關，三個以上為選單。 */
export function CodePointControl({
  point,
  control,
  context,
}: {
  point: Point;
  control: CodeControl;
  context: ControlContext;
}) {
  const { data, readings, commands } = context;
  const label = nameOrUnnamed(point.pointName);
  const code = rangeLabel(point, data);
  const command =
    commands.codeCommands.sentValue(point.id) ??
    String(readings.valueOf(point));
  const send = (next: string) =>
    commands.reportFailure(
      point,
      commands.codeCommands.send(point.id, next, Number(next)),
    );
  const feedbackNode = (
    <CodeFeedback
      point={point}
      control={control}
      command={command}
      context={context}
    />
  );
  if (control.kind === 'switch') {
    const on = command === control.on.code;
    return (
      <div className="device-control">
        <Switch
          label={`${label} ${code}`}
          on={on}
          onToggle={() => commands.sendSwitch(point, !on)}
          onText={control.on.text || '開啟'}
          offText={control.off.text || '關閉'}
          disabled={context.readings.isOffline(point)}
        />
        {feedbackNode}
      </div>
    );
  }
  return (
    <ControlSelect
      label={`${label} ${code}`}
      value={command}
      options={control.options}
      onSelect={send}
      disabled={readings.isOffline(point)}
    >
      {feedbackNode}
    </ControlSelect>
  );
}
