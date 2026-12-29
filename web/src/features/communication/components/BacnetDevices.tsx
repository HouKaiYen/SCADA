import { Fragment, useState, type ReactNode } from 'react';
import './communication.css';
import { confirmAction } from '@/shared/ui';
import { isBacnet, type BacnetDevice } from '../model/address';
import { moduleStatus, type AddressUsage } from '../model/address-usage';
import type { BacnetDraft } from '../model/bacnet';
import type { LinkStatus } from '../model/communication';
import type { CommunicationData } from '../model/communication-data';
import { AddressSection } from './AddressSection';
import { BacnetDeviceForm } from './BacnetDeviceForm';
import { BacnetObjectTypeHelp } from './BacnetObjectTypeHelp';
import type { ReportSaveError } from './use-communication-edit';

/** ② 的 BACnet/IP 設備：維護設備的 IP 與連接埠，展開可管理設備的物件。 */
export function BacnetDevices({
  data,
  usage,
  startNew = false,
  onChange,
  onReject,
  renderStatus,
  renderActions,
}: {
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  /** 由「新增連線」選擇 BACnet/IP 時，直接打開新增表單 */
  startNew?: boolean;
  onChange: (
    next: CommunicationData,
    reportError?: ReportSaveError,
  ) => Promise<boolean> | void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
  renderStatus: (status: LinkStatus) => ReactNode;
  /** 設備列另外的操作，由頁面提供 */
  renderActions?: (moduleId: string) => ReactNode;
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

  async function change(next: CommunicationData, text: string) {
    const saved = await onChange(next);
    if (saved === false) return false;
    if (text) setMessage(text);
    return true;
  }

  function reject(text: string) {
    setMessage('');
    onReject(text);
  }

  async function save(draft: BacnetDraft, reportError?: ReportSaveError) {
    const values = {
      name: draft.name.trim(),
      host: draft.host.trim(),
      port: Number(draft.port),
      roundPauseMs: Number(draft.roundPauseMs),
    };
    if (original) {
      const saved = await onChange(
        {
          ...data,
          modules: data.modules.map((item) =>
            item.id === original.id ? { ...original, ...values } : item,
          ),
        },
        reportError,
      );
      if (saved === false) return false;
      setMessage(`已更新「${values.name}」。`);
      return true;
    }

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
    setEditing(undefined);
    return true;
  }

  async function remove(device: BacnetDevice) {
    const { count, assigned } = usageOf(device);
    if (assigned > 0) {
      reject(
        `「${device.name}」有 ${assigned} 個物件已分配給設備，請先在 ③ 移除點位。`,
      );
      return;
    }
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${device.name}」及其 ${count} 個物件？`,
        danger: true,
      }))
    )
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
        {editing !== 'new' && (
          <button type="button" onClick={() => setEditing('new')}>
            ＋ 新增 BACnet 設備
          </button>
        )}
      </div>
      <p className="hint">
        建立設備的 IP，再依廠商點表加入物件；物件代表的狀態、單位與警報於 ③
        設定。
      </p>
      <BacnetObjectTypeHelp />

      {editing !== undefined && (
        <BacnetDeviceForm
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
                            aria-haspopup="dialog"
                            onClick={() => setEditing(device.id)}
                          >
                            編輯
                          </button>
                          {renderActions?.(device.id)}
                          <button
                            type="button"
                            className="danger"
                            onClick={() => remove(device)}
                          >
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
