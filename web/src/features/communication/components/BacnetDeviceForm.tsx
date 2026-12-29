import { Dialog, PageSave } from '@/shared/ui';
import { useState } from 'react';
import type { BacnetDevice } from '../model/address';
import { networkRoundPauseMs } from '../model/communication';
import {
  defaultBacnetPort,
  validateBacnetDevice,
  type BacnetDraft,
} from '../model/bacnet';
import { CommunicationEditActions } from './CommunicationEditActions';
import {
  useCommunicationEdit,
  type ReportSaveError,
} from './use-communication-edit';

const fields = [
  { key: 'name', label: '設備名稱', placeholder: '例如 冰水主機 CH-02' },
  { key: 'host', label: 'IP', placeholder: '192.168.20.12' },
  { key: 'port', label: '連接埠', placeholder: String(defaultBacnetPort) },
  {
    key: 'roundPauseMs',
    label: '每輪間隔（毫秒）',
    placeholder: String(networkRoundPauseMs),
  },
] as const;

/** 新增或編輯 BACnet/IP 設備。 */
export function BacnetDeviceForm({
  devices,
  original,
  onSubmit,
  onCancel,
}: {
  devices: readonly BacnetDevice[];
  original?: BacnetDevice;
  onSubmit: (
    draft: BacnetDraft,
    reportError?: ReportSaveError,
  ) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<BacnetDraft>({
    name: original?.name ?? '',
    host: original?.host ?? '',
    port: String(original?.port ?? defaultBacnetPort),
    roundPauseMs: String(original?.roundPauseMs ?? networkRoundPauseMs),
  });
  const [errors, setErrors] = useState<Partial<BacnetDraft>>({});
  const edit = useCommunicationEdit();
  const form = (
    <form
      className="connection-form bacnet-form"
      aria-label={original ? `編輯 ${original.name}` : '新增 BACnet 設備'}
      onSubmit={(event) => {
        event.preventDefault();
        const next = validateBacnetDevice(draft, devices, original?.id);
        setErrors(next);
        if (Object.keys(next).length > 0) return;
        if (original) {
          void edit.save(event.currentTarget, (reportError) =>
            onSubmit(draft, reportError),
          );
        } else {
          void onSubmit(draft);
        }
      }}
    >
      <div className="connection-fields" inert={edit.saving}>
        {fields.map(({ key, label, placeholder }) => (
          <label key={key} className="connection-field">
            <span>{label}</span>
            <input
              value={draft[key]}
              placeholder={placeholder}
              inputMode={
                key === 'port' || key === 'roundPauseMs' ? 'numeric' : undefined
              }
              aria-invalid={errors[key] ? true : undefined}
              aria-describedby={errors[key] ? `bacnet-${key}-error` : undefined}
              onChange={(event) =>
                setDraft({ ...draft, [key]: event.target.value })
              }
            />
            {errors[key] && (
              <span className="field-error" id={`bacnet-${key}-error`}>
                {errors[key]}
              </span>
            )}
          </label>
        ))}
      </div>
      <p className="hint">
        系統會持續讀取：全部物件讀完一輪後，休息「每輪間隔」再讀下一輪，0
        為立即再讀。設備來不及回應時調大。
      </p>
      {original ? (
        <CommunicationEditActions saving={edit.saving} error={edit.error} />
      ) : (
        <div className="connection-actions">
          <PageSave dirty beside />
          <button type="button" onClick={onCancel}>
            取消
          </button>
        </div>
      )}
    </form>
  );
  return original ? (
    <Dialog
      title={`編輯 BACnet 設備「${original.name}」`}
      closeOnBackdrop={false}
      preventClose={edit.saving}
      onClose={onCancel}
    >
      {form}
    </Dialog>
  ) : (
    form
  );
}
