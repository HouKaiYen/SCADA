import type { DeviceCommands } from '@/features/equipment/hooks/use-device-commands';
import { Toast } from '@/shared/ui';

/** 控制沒有執行的原因；看過後才關閉。 */
export function ControlErrorNotice({ commands }: { commands: DeviceCommands }) {
  const { controlError, clearControlError } = commands;
  return (
    controlError && (
      <Toast
        tone="error"
        sticky
        title="控制沒有執行"
        onClose={clearControlError}
      >
        <p>{controlError}</p>
      </Toast>
    )
  );
}
