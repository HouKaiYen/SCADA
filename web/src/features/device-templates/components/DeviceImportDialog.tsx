import type { ModbusConnection } from '@/features/communication';
import type { EquipmentData } from '@/features/equipment';
import { Dialog, DialogClose } from '@/shared/ui';
import { useDeviceImport } from '../hooks/use-device-import';
import { DeviceFileField } from './DeviceFileField';
import { ImportPreview } from './ImportPreview';
import { ImportTargetFields } from './ImportTargetFields';

/**
 * 匯入設備：選設備設定檔、連線（現有或新的 IP）、Unit ID 與迴路，
 * 一次建立連線、通訊模組與位址，以及 ③ 每個迴路的設備與點位。
 */
export function DeviceImportDialog({
  connections,
  data,
  onImported,
  onCancel,
  mode = 'import',
}: {
  connections: readonly ModbusConnection[];
  data: EquipmentData;
  /** 伺服器匯入成功後通知，由呼叫端重新讀取 */
  onImported: (message: string) => void;
  onCancel: () => void;
  mode?: 'import' | 'create';
}) {
  const form = useDeviceImport(connections, data, onImported);
  const { template, plan, problems, sending, setRejected, submit } = form;
  const action = mode === 'create' ? '建立' : '匯入';

  return (
    <Dialog
      title={mode === 'create' ? '從設備設定檔建立' : '匯入設備'}
      closeOnBackdrop={false}
      preventClose={sending}
      onClose={onCancel}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onChange={() => setRejected([])}
      >
        <div className="import-grid">
          <DeviceFileField form={form} />

          {template && (
            <ImportTargetFields
              form={form}
              template={template}
              connections={connections}
            />
          )}
        </div>

        <ImportPreview form={form} />

        <div className="dialog__actions">
          <button
            className="primary"
            disabled={!plan || problems.length > 0 || sending}
          >
            {plan ? `${action} ${plan.equipment.length} 台設備` : action}
          </button>
          <DialogClose disabled={sending}>取消</DialogClose>
        </div>
      </form>
    </Dialog>
  );
}
