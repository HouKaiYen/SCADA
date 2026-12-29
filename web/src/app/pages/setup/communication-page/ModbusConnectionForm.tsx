import {
  ConnectionForm,
  connectionLabel,
  toConnection,
  type ModbusConnection,
} from '@/features/communication';
import type { Editing } from './editing';

/** 新增或編輯 Modbus 連線的表單；送出後交給頁面儲存。 */
export function ModbusConnectionForm({
  editing,
  original,
  connections,
  onCancel,
  onSave,
}: {
  editing: Editing;
  original: ModbusConnection | undefined;
  connections: ModbusConnection[];
  onCancel: () => void;
  /** 新增時另帶新連線的識別碼 */
  onSave: (
    next: ModbusConnection[],
    message: string,
    addedId?: string,
    reportError?: (message: string) => void,
  ) => Promise<boolean>;
}) {
  return (
    <ConnectionForm
      key={editing?.mode === 'edit' ? editing.id : 'new'}
      transport={editing?.mode === 'new' ? editing.transport : undefined}
      connections={connections}
      original={original}
      onCancel={onCancel}
      onSubmit={(draft, reportError) => {
        if (original) {
          const updated = toConnection(draft, original.id, original.devices);
          return onSave(
            connections.map((item) =>
              item.id === original.id ? updated : item,
            ),
            `已更新「${connectionLabel(updated)}」。`,
            undefined,
            reportError,
          );
        } else {
          const added = toConnection(draft, crypto.randomUUID());
          return onSave(
            [...connections, added],
            `已新增「${connectionLabel(added)}」，請接著新增通訊模組。`,
            added.id,
          );
        }
      }}
    />
  );
}
