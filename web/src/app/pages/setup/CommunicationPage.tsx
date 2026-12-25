import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import {
  aggregateStatus,
  BacnetDevices,
  communicationQuery,
  ConnectionForm,
  connectionLabel,
  DiagnosticReadingsProvider,
  formatSerial,
  loadConnections,
  ModuleSection,
  modulesOf,
  moduleStatus,
  readingsKey,
  syncBacnet,
  syncModbus,
  toConnection,
  withTiming,
  type AddressUsage,
  type CommunicationData,
  type ModbusConnection,
} from '@/features/communication';
import { DeviceImportDialog } from '@/features/device-templates';
import {
  addressUsage,
  type EquipmentData,
  equipmentQuery,
  loadEquipmentData,
  saveEquipmentData,
} from '@/features/equipment';
import { allMessages } from '@/shared/api';
import { CountdownToast, StatusBadge } from '@/shared/ui';

type Transport = 'tcp' | 'rtu';
type Editing =
  | { mode: 'new'; transport: Transport }
  | { mode: 'edit'; id: string }
  | undefined;

/** 建置流程 ② 通訊連線。 */
export function CommunicationPage() {
  const queryClient = useQueryClient();
  const [connections, setConnections] = useState(loadConnections);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Editing>();
  const [message, setMessage] = useState('');
  const [rejection, setRejection] = useState<{ id: number; text: string }>();
  const closeRejection = () => setRejection(undefined);
  const [io, setIo] = useState(loadEquipmentData);
  // 按「新增連線」後選擇類型
  const [choosing, setChoosing] = useState(false);
  // 選擇 BACnet/IP 時遞增，讓 BACnet 區塊重新打開新增表單
  const [bacnetNew, setBacnetNew] = useState(0);
  const [importing, setImporting] = useState(false);

  /**
   * 把修改送到伺服器並立即生效；通訊設定須先於引用它的設備點位。
   * 失敗時不套用並提示原因；不論成功或失敗，畫面都以伺服器目前的內容為準。
   */
  async function apply(
    nextConnections: ModbusConnection[],
    nextIo: EquipmentData,
    text: string,
  ) {
    if (saving) return;
    setSaving(true);
    try {
      await syncModbus(
        { connections, data: io },
        { connections: nextConnections, data: nextIo },
      );
      await syncBacnet(io, nextIo);
      saveEquipmentData(nextIo);
      setEditing(undefined);
      if (text) setMessage(text);
      closeRejection();
    } catch (error) {
      reject(
        error instanceof Error
          ? allMessages(error)
              .map((item) => item.message)
              .join('；')
          : '儲存失敗',
      );
    } finally {
      await reload();
      setSaving(false);
    }
  }

  async function reload() {
    await queryClient.refetchQueries({ queryKey: communicationQuery.queryKey });
    // 新增的位址或改過的站號立即重讀，不必等下一次推送
    void queryClient.invalidateQueries({ queryKey: readingsKey });
    setConnections(loadConnections());
    setIo(loadEquipmentData());
  }

  /** 匯入在伺服器完成：設備與點位、通訊資料都重新讀取 */
  async function imported(text: string) {
    setImporting(false);
    setSaving(true);
    await queryClient.refetchQueries({ queryKey: equipmentQuery.queryKey });
    await reload();
    setSaving(false);
    setMessage(text);
    closeRejection();
  }

  const commit = (next: ModbusConnection[], text: string) =>
    apply(next, io, text);

  function reject(text: string) {
    setMessage('');
    setRejection((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }

  const changeIo = (next: EquipmentData, text: string) =>
    apply(connections, next, text);

  /** 通訊資料併回預覽資料（設備與點位不變） */
  const changeCommunication = (next: CommunicationData, text: string) =>
    changeIo({ ...io, ...next }, text);
  const usage = addressUsage(io);

  function remove(connection: ModbusConnection) {
    const count = modulesOf(io.modules, connection.id).length;
    if (count > 0) {
      reject(
        `「${connectionLabel(connection)}」底下仍有 ${count} 個通訊模組，請先刪除模組後再刪除連線。`,
      );
      return;
    }
    if (!window.confirm(`確定刪除「${connectionLabel(connection)}」？`)) return;
    commit(
      connections.filter((item) => item.id !== connection.id),
      `已刪除「${connectionLabel(connection)}」。`,
    );
  }

  const original =
    editing?.mode === 'edit'
      ? connections.find((item) => item.id === editing.id)
      : undefined;
  const tcp = connections.filter((item) => item.transport === 'tcp');
  const rtu = connections.filter((item) => item.transport === 'rtu');

  return (
    <DiagnosticReadingsProvider>
      <div className="communication">
        <div className="communication-toolbar">
          <p className="hint">
            建立通訊通道、模組與位址，或 BACnet/IP 設備與物件；設備與警報於 ③
            設定。
          </p>
          <div className="row-actions">
            <button
              type="button"
              title="選設備設定檔，自動建立連線、通訊位址與 ③ 的設備、點位"
              onClick={() => {
                setChoosing(false);
                setMessage('');
                setImporting(true);
              }}
            >
              匯入設備
            </button>
            <button
              type="button"
              className="primary"
              aria-expanded={choosing}
              onClick={() => {
                setChoosing(!choosing);
                setMessage('');
              }}
            >
              ＋ 新增連線
            </button>
          </div>
        </div>
        {choosing && (
          <div
            className="connection-choice"
            role="group"
            aria-label="選擇要新增的連線類型"
          >
            <span>要新增哪種？</span>
            {(
              [
                ['tcp', 'Modbus TCP', '閘道或 TCP 設備'],
                ['rtu', 'Modbus RTU', 'RS-485 匯流排'],
                ['bacnet', 'BACnet/IP', 'BACnet 設備'],
              ] as const
            ).map(([value, name, detail]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setChoosing(false);
                  if (value === 'bacnet') {
                    setEditing(undefined);
                    setBacnetNew((count) => count + 1);
                  } else setEditing({ mode: 'new', transport: value });
                }}
              >
                <strong>{name}</strong>
                <small>{detail}</small>
              </button>
            ))}
            <button
              type="button"
              className="link-button"
              onClick={() => setChoosing(false)}
            >
              取消
            </button>
          </div>
        )}

        <output className="communication-message" aria-live="polite">
          {message}
        </output>

        {rejection && (
          <CountdownToast
            key={rejection.id}
            message={rejection.text}
            onClose={closeRejection}
          />
        )}

        {connections.length === 0 && (
          <section className="panel">
            <p>
              尚未建立任何 Modbus 通訊通道。若案場有 Modbus TCP 閘道、TCP IO
              設備或 RS-485 匯流排，請按「新增連線」建立；只使用 BACnet/IP
              的案場可直接在下方新增 BACnet 設備。
            </p>
          </section>
        )}

        <ConnectionTable
          title="Modbus TCP"
          form={
            editingTransport(editing, original) === 'tcp' ? (
              <ConnectionForm
                key={editing?.mode === 'edit' ? editing.id : 'new'}
                transport={
                  editing?.mode === 'new' ? editing.transport : undefined
                }
                connections={connections}
                original={original}
                onCancel={() => setEditing(undefined)}
                onSubmit={(draft) => {
                  if (original) {
                    const updated = toConnection(
                      draft,
                      original.id,
                      original.devices,
                    );
                    commit(
                      connections.map((item) =>
                        item.id === original.id ? updated : item,
                      ),
                      `已更新「${connectionLabel(updated)}」。`,
                    );
                  } else {
                    const added = toConnection(draft, crypto.randomUUID());
                    commit(
                      [...connections, added],
                      `已新增「${connectionLabel(added)}」。`,
                    );
                  }
                }}
              />
            ) : undefined
          }
          io={io}
          usage={usage}
          onIoChange={changeCommunication}
          onReject={reject}
          connections={tcp}
          columns={['IP', '連接埠']}
          cells={(item) =>
            item.transport === 'tcp'
              ? [item.host, withTiming(String(item.port), item)]
              : []
          }
          onEdit={(item) => {
            setEditing({ mode: 'edit', id: item.id });
            setMessage('');
          }}
          onDelete={remove}
        />
        <ConnectionTable
          title="Modbus RTU 匯流排"
          form={
            editingTransport(editing, original) === 'rtu' ? (
              <ConnectionForm
                key={editing?.mode === 'edit' ? editing.id : 'new'}
                transport={
                  editing?.mode === 'new' ? editing.transport : undefined
                }
                connections={connections}
                original={original}
                onCancel={() => setEditing(undefined)}
                onSubmit={(draft) => {
                  if (original) {
                    const updated = toConnection(
                      draft,
                      original.id,
                      original.devices,
                    );
                    commit(
                      connections.map((item) =>
                        item.id === original.id ? updated : item,
                      ),
                      `已更新「${connectionLabel(updated)}」。`,
                    );
                  } else {
                    const added = toConnection(draft, crypto.randomUUID());
                    commit(
                      [...connections, added],
                      `已新增「${connectionLabel(added)}」。`,
                    );
                  }
                }}
              />
            ) : undefined
          }
          io={io}
          usage={usage}
          onIoChange={changeCommunication}
          onReject={reject}
          connections={rtu}
          columns={['序列埠', '串列參數']}
          cells={(item) =>
            item.transport === 'rtu'
              ? [item.serialPort, withTiming(formatSerial(item), item)]
              : []
          }
          onEdit={(item) => {
            setEditing({ mode: 'edit', id: item.id });
            setMessage('');
          }}
          onDelete={remove}
        />

        <BacnetDevices
          key={bacnetNew}
          startNew={bacnetNew > 0}
          data={io}
          usage={usage}
          onChange={(next) => changeCommunication(next, '')}
          onReject={reject}
          renderStatus={(status) => <StatusBadge status={status} />}
        />

        {importing && (
          <DeviceImportDialog
            connections={connections}
            data={io}
            onCancel={() => setImporting(false)}
            onImported={(text) => void imported(text)}
          />
        )}
      </div>
    </DiagnosticReadingsProvider>
  );
}

/** 編輯中或新增中的表單屬於哪一種連線 */
const editingTransport = (editing: Editing, original?: ModbusConnection) =>
  editing?.mode === 'new' ? editing.transport : original?.transport;

function ConnectionTable({
  title,
  io,
  usage,
  onIoChange,
  onReject,
  connections,
  columns,
  cells,
  onEdit,
  onDelete,
  form,
}: {
  title: string;
  /** 此類連線的新增或編輯表單 */
  form?: ReactNode;
  io: CommunicationData;
  usage: AddressUsage;
  onIoChange: (next: CommunicationData, message: string) => void;
  onReject: (message: string) => void;
  connections: readonly ModbusConnection[];
  columns: readonly string[];
  cells: (item: ModbusConnection) => string[];
  onEdit: (item: ModbusConnection) => void;
  onDelete: (item: ModbusConnection) => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  if (connections.length === 0 && !form) return null;
  const span = columns.length + 3;
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      {form}
      {connections.length > 0 && (
        <div className="table-scroll">
          <table className="connection-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th scope="col" key={column}>
                    {column}
                  </th>
                ))}
                <th scope="col">通訊模組</th>
                <th scope="col">通訊狀態</th>
                <th scope="col">
                  <span className="visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {connections.map((item) => {
                const open = expanded === item.id;
                return [
                  <tr key={item.id}>
                    {cells(item).map((cell, index) =>
                      index === 0 ? (
                        <th scope="row" key={columns[index]}>
                          {cell}
                        </th>
                      ) : (
                        <td key={columns[index]}>{cell}</td>
                      ),
                    )}
                    <td>
                      <button
                        type="button"
                        className="link-button"
                        aria-expanded={open}
                        aria-controls={`modules-${item.id}`}
                        onClick={() => setExpanded(open ? undefined : item.id)}
                      >
                        {modulesOf(io.modules, item.id).length} 個
                        {open ? ' ▲' : ' ▼'}
                      </button>
                    </td>
                    <td>
                      <StatusBadge
                        status={aggregateStatus(
                          modulesOf(io.modules, item.id).map((module) => {
                            const status = moduleStatus(module, usage);
                            return status === 'online'
                              ? { good: 1, lost: 0 }
                              : status === 'offline'
                                ? { good: 0, lost: 1 }
                                : { good: 0, lost: 0 };
                          }),
                        )}
                      />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button type="button" onClick={() => onEdit(item)}>
                          編輯
                        </button>
                        <button type="button" onClick={() => onDelete(item)}>
                          刪除
                        </button>
                      </div>
                    </td>
                  </tr>,
                  open && (
                    <tr key={`${item.id}-modules`} id={`modules-${item.id}`}>
                      <td colSpan={span} className="attached-devices">
                        <ModuleSection
                          connectionId={item.id}
                          transport={item.transport}
                          data={io}
                          usage={usage}
                          onChange={onIoChange}
                          onReject={onReject}
                          renderStatus={(status) => (
                            <StatusBadge status={status} />
                          )}
                        />
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
