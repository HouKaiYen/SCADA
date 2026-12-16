import { Fragment, useState, type ReactNode } from 'react';
import './communication.css';
import { isBacnet, type BacnetDevice } from '../model/address';
import { moduleStatus, type AddressUsage } from '../model/address-usage';
import {
  defaultBacnetPort,
  validateBacnetDevice,
  type BacnetDraft,
} from '../model/bacnet';
import { objectTypes } from '../model/bacnet-objects';
import type { LinkStatus } from '../model/communication';
import type { CommunicationData } from '../model/communication-data';
import { AddressSection } from './AddressSection';

/** ② 的 BACnet/IP 設備：維護設備的 IP 與連接埠，展開可管理設備的物件。 */
export function BacnetDevices({
  data,
  usage,
  startNew = false,
  onChange,
  onReject,
  renderStatus,
}: {
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  /** 由「新增連線」選擇 BACnet/IP 時，直接打開新增表單 */
  startNew?: boolean;
  onChange: (next: CommunicationData) => void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
  renderStatus: (status: LinkStatus) => ReactNode;
}) {
  const [editing, setEditing] = useState<string | undefined>(
    startNew ? 'new' : undefined,
  );
  const [open, setOpen] = useState<string>();
  // 結果顯示在本區內，頁面上方的訊息在此處操作時看不到
  const [message, setMessage] = useState('');
  const devices = data.modules.filter(isBacnet);
  const original = devices.find((item) => item.id === editing);

  const usageOf = (device: BacnetDevice) => {
    const objects = data.addresses.filter(
      (item) => item.moduleId === device.id,
    );
    const assigned = objects.filter(
      (item) => usage.pointsOn(item.id) > 0,
    ).length;
    return { count: objects.length, assigned };
  };

  function change(next: CommunicationData, text: string) {
    onChange(next);
    if (text) setMessage(text);
  }

  function reject(text: string) {
    setMessage('');
    onReject(text);
  }

  function save(draft: BacnetDraft) {
    const values = {
      name: draft.name.trim(),
      host: draft.host.trim(),
      port: Number(draft.port),
    };
    if (original) {
      change(
        {
          ...data,
          modules: data.modules.map((item) =>
            item.id === original.id ? { ...original, ...values } : item,
          ),
        },
        `已更新「${values.name}」。`,
      );
    } else {
      const id = crypto.randomUUID();
      change(
        {
          ...data,
          modules: [
            ...data.modules,
            { id, protocol: 'bacnetIp', online: true, ...values },
          ],
        },
        `已新增「${values.name}」，請接著建立它的物件。`,
      );
      setOpen(id);
    }
    setEditing(undefined);
  }

  function remove(device: BacnetDevice) {
    const { count, assigned } = usageOf(device);
    if (assigned > 0) {
      reject(
        `「${device.name}」有 ${assigned} 個物件已分配給設備，請先在 ③ 移除點位。`,
      );
      return;
    }
    if (!window.confirm(`確定刪除「${device.name}」及其 ${count} 個物件？`))
      return;
    change(
      {
        ...data,
        modules: data.modules.filter((item) => item.id !== device.id),
        addresses: data.addresses.filter((item) => item.moduleId !== device.id),
      },
      `已刪除「${device.name}」。`,
    );
  }

  return (
    <section className="panel" aria-labelledby="bacnet-title">
      <div className="bacnet-head">
        <h3 id="bacnet-title">BACnet/IP 設備</h3>
        {editing === undefined && (
          <button type="button" onClick={() => setEditing('new')}>
            ＋ 新增 BACnet 設備
          </button>
        )}
      </div>
      <p className="hint">
        建立設備的 IP，再依廠商點表加入物件；物件代表的狀態、單位與警報於 ③
        設定。
      </p>
      <ObjectTypeHelp />

      {editing !== undefined && (
        <DeviceForm
          key={editing}
          devices={devices}
          original={original}
          onSubmit={save}
          onCancel={() => setEditing(undefined)}
        />
      )}

      <output className="communication-message" aria-live="polite">
        {message}
      </output>

      {devices.length === 0 ? (
        <p>尚無 BACnet/IP 設備。</p>
      ) : (
        <div className="table-scroll">
          <table className="connection-table">
            <thead>
              <tr>
                <th scope="col">設備</th>
                <th scope="col">IP</th>
                <th scope="col">連接埠</th>
                <th scope="col">物件</th>
                <th scope="col">通訊狀態</th>
                <th scope="col">
                  <span className="visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {devices.map((device) => {
                const { count, assigned } = usageOf(device);
                const expanded = open === device.id;
                return (
                  <Fragment key={device.id}>
                    <tr>
                      <th scope="row">{device.name}</th>
                      <td>{device.host}</td>
                      <td>{device.port}</td>
                      <td>
                        <button
                          type="button"
                          className="link-button"
                          aria-expanded={expanded}
                          aria-controls={`objects-${device.id}`}
                          onClick={() =>
                            setOpen(expanded ? undefined : device.id)
                          }
                        >
                          {count} 個（已分配 {assigned}）
                          {expanded ? ' ▲' : ' ▼'}
                        </button>
                      </td>
                      <td>{renderStatus(moduleStatus(device, usage))}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            onClick={() => setEditing(device.id)}
                          >
                            編輯
                          </button>
                          <button type="button" onClick={() => remove(device)}>
                            刪除
                          </button>
                        </div>
                      </td>
                    </tr>
                    {expanded && (
                      <tr id={`objects-${device.id}`}>
                        <td colSpan={6} className="attached-devices">
                          <AddressSection
                            module={device}
                            data={data}
                            usage={usage}
                            onChange={change}
                            onReject={reject}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ObjectTypeHelp() {
  return (
    <details className="bacnet-help">
      <summary>第一次設定 BACnet？物件類型說明</summary>
      <p className="hint">
        BACnet 設備把每個狀態或數值稱為「物件」，以類型加編號表示，例如
        AI-1。請向設備廠商索取 BACnet 點表（物件清單）與設備 IP，連接埠通常是
        47808（點表可能寫成 0xBAC0）。經由 BACnet 路由器連接的 MS/TP
        設備目前不支援。
      </p>
      <div className="table-scroll">
        <table className="connection-table">
          <thead>
            <tr>
              <th scope="col">類型</th>
              <th scope="col">名稱</th>
              <th scope="col">用途</th>
              <th scope="col">讀寫</th>
            </tr>
          </thead>
          <tbody>
            {objectTypes.map((item) => (
              <tr key={item.area}>
                <th scope="row">{item.code}</th>
                <td>{item.name}</td>
                <td>{item.usage}</td>
                <td>{item.writable ? '可控制' : '唯讀'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const fields = [
  { key: 'name', label: '設備名稱', placeholder: '例如 冰水主機 CH-02' },
  { key: 'host', label: 'IP', placeholder: '192.168.20.12' },
  { key: 'port', label: '連接埠', placeholder: String(defaultBacnetPort) },
] as const;

function DeviceForm({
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
