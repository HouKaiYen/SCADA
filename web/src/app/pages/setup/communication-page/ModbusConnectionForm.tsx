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
  onSave: (next: ModbusConnection[], message: string, addedId?: string) => void;
}) {
  return (
    <ConnectionForm
      key={editing?.mode === 'edit' ? editing.id : 'new'}
      transport={editing?.mode === 'new' ? editing.transport : undefined}
      connections={connections}
      original={original}
      onCancel={onCancel}
      onSubmit={(draft) => {
        if (original) {
          const updated = toConnection(draft, original.id, original.devices);
          onSave(
            connections.map((item) =>
              item.id === original.id ? updated : item,
            ),
            `已更新「${connectionLabel(updated)}」。`,
          );
        } else {
          const added = toConnection(draft, crypto.randomUUID());
          onSave(
            [...connections, added],
            `已新增「${connectionLabel(added)}」，請接著新增通訊模組。`,
            added.id,
          );
        }
      }}
    />
  );
}
