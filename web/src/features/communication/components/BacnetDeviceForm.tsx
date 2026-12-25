import { useState } from 'react';
import type { BacnetDevice } from '../model/address';
import {
  defaultBacnetPort,
  validateBacnetDevice,
  type BacnetDraft,
} from '../model/bacnet';

const fields = [
  { key: 'name', label: '設備名稱', placeholder: '例如 冰水主機 CH-02' },
  { key: 'host', label: 'IP', placeholder: '192.168.20.12' },
  { key: 'port', label: '連接埠', placeholder: String(defaultBacnetPort) },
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
  onSubmit: (draft: BacnetDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<BacnetDraft>({
    name: original?.name ?? '',
    host: original?.host ?? '',
    port: String(original?.port ?? defaultBacnetPort),
  });
  const [errors, setErrors] = useState<Partial<BacnetDraft>>({});
  return (
    <form
      className="connection-form bacnet-form"
      aria-label={original ? `編輯 ${original.name}` : '新增 BACnet 設備'}
      onSubmit={(event) => {
        event.preventDefault();
        const next = validateBacnetDevice(draft, devices, original?.id);
        setErrors(next);
        if (Object.keys(next).length === 0) onSubmit(draft);
      }}
    >
      <div className="connection-fields">
        {fields.map(({ key, label, placeholder }) => (
          <label key={key} className="connection-field">
            <span>{label}</span>
            <input
              value={draft[key]}
              placeholder={placeholder}
              inputMode={key === 'port' ? 'numeric' : undefined}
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
      <div className="connection-actions">
        <button className="primary">
          {original ? '儲存變更' : '新增設備'}
        </button>
        <button type="button" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  );
}
