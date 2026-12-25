import { useEffect, useId, useRef } from 'react';
import type { ModbusConnection } from '@/features/communication';
import type { EquipmentData } from '@/features/equipment';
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
}: {
  connections: readonly ModbusConnection[];
  data: EquipmentData;
  /** 伺服器匯入成功後通知，由呼叫端重新讀取 */
  onImported: (message: string) => void;
  onCancel: () => void;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useDeviceImport(connections, data, onImported);
  const { template, plan, problems, sending, setRejected, submit } = form;

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="icon-dialog device-import-dialog"
      aria-labelledby={titleId}
      onClose={onCancel}
    >
      <form
        className="icon-dialog-body"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        onChange={() => setRejected([])}
      >
        <header className="icon-dialog-head">
          <h3 id={titleId}>匯入設備</h3>
        </header>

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

        <div className="connection-actions">
          <button
            className="primary"
            disabled={!plan || problems.length > 0 || sending}
          >
            {plan ? `匯入 ${plan.equipment.length} 台設備` : '匯入'}
          </button>
          <button type="button" onClick={() => dialog.current?.close()}>
            取消
          </button>
        </div>
      </form>
    </dialog>
  );
}
