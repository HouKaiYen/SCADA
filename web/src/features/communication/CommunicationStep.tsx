import { useCallback, useState } from 'react';
import {
  aggregateStatus,
  connectionLabel,
  formatSerial,
  toConnection,
  type BacnetEndpoint,
  type LinkStatus,
  type ModbusConnection,
} from './communication';
import {
  demoBacnetEndpoints,
  loadConnections,
  saveConnections,
} from './communication-store';
import { moduleStatus, type IoData } from '../io/io';
import { loadIo, saveIo } from '../io/io-store';
import { ModulePanel } from '../io/ModulePanel';
import { CountdownToast } from '../../shared/ui/CountdownToast';
import { ConnectionForm } from './ConnectionForm';
import './communication.css';

const statusLabels: Record<LinkStatus, { icon: string; text: string }> = {
  online: { icon: '●', text: '正常' },
  partial: { icon: '◐', text: '部分中斷' },
  offline: { icon: '✕', text: '中斷' },
  noData: { icon: '○', text: '無資料' },
};

export function StatusBadge({ status }: { status: LinkStatus }) {
  const label = statusLabels[status];
  return (
    <span className="link-status" data-status={status}>
      <span aria-hidden="true">{label.icon} </span>
      {label.text}
    </span>
  );
}

type Editing = { mode: 'new' } | { mode: 'edit'; id: string } | undefined;

/** 建置流程 ② 通訊連線。 */
export function CommunicationStep() {
  const [connections, setConnections] = useState(loadConnections);
  const [editing, setEditing] = useState<Editing>();
  const [message, setMessage] = useState('');
  const [rejection, setRejection] = useState<{ id: number; text: string }>();
  const closeRejection = useCallback(() => setRejection(undefined), []);
  const [io, setIo] = useState(loadIo);
  const bacnet: readonly BacnetEndpoint[] = demoBacnetEndpoints;

  function commit(next: ModbusConnection[], text: string) {
    setConnections(next);
    saveConnections(next);
    setEditing(undefined);
    setMessage(text);
    closeRejection();
  }

  function reject(text: string) {
    setMessage('');
    setRejection((current) => ({ id: (current?.id ?? 0) + 1, text }));
  }

  function changeIo(next: IoData, text: string) {
    setIo(next);
    saveIo(next);
    if (!text) return;
    setMessage(text);
    closeRejection();
  }

  function remove(connection: ModbusConnection) {
    const count = io.modules.filter(
      (item) => item.connectionId === connection.id,
    ).length;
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
    <div className="communication">
      <div className="communication-toolbar">
        <p className="hint">
          在這裡建立通訊通道、通道底下的通訊模組（IO
          模組、PLC、電表等）及模組的通訊位址； 位址對應的設備、狀態與警報於 ③
          點位分配設定。
        </p>
        {!editing && (
          <button
            type="button"
            className="primary"
            onClick={() => {
              setEditing({ mode: 'new' });
              setMessage('');
            }}
          >
            ＋ 新增連線
          </button>
        )}
      </div>

      {editing && (
        <ConnectionForm
          key={editing.mode === 'edit' ? editing.id : 'new'}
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
            的案場可直接前往下一步。
          </p>
        </section>
      )}

      <ConnectionTable
        title="Modbus TCP"
        io={io}
        onIoChange={changeIo}
        onReject={reject}
        connections={tcp}
        columns={['IP', '連接埠']}
        cells={(item) =>
          item.transport === 'tcp' ? [item.host, String(item.port)] : []
        }
        onEdit={(item) => {
          setEditing({ mode: 'edit', id: item.id });
          setMessage('');
        }}
        onDelete={remove}
      />
      <ConnectionTable
        title="Modbus RTU 匯流排"
        io={io}
        onIoChange={changeIo}
        onReject={reject}
        connections={rtu}
        columns={['序列埠', '串列參數']}
        cells={(item) =>
          item.transport === 'rtu' ? [item.serialPort, formatSerial(item)] : []
        }
        onEdit={(item) => {
          setEditing({ mode: 'edit', id: item.id });
          setMessage('');
        }}
        onDelete={remove}
      />

      <section className="panel" aria-labelledby="bacnet-title">
        <h3 id="bacnet-title">BACnet/IP 設備</h3>
        <p className="hint">位址於 ③ 設備與點位設定，此處僅供檢視。</p>
        {bacnet.length === 0 ? (
          <p>尚無 BACnet/IP 設備。</p>
        ) : (
          <div className="table-scroll">
            <table className="connection-table">
              <thead>
                <tr>
                  <th scope="col">設備</th>
                  <th scope="col">IP 位址</th>
                  <th scope="col">連接埠</th>
                  <th scope="col">通訊狀態</th>
                </tr>
              </thead>
              <tbody>
                {bacnet.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.name}</th>
                    <td>{item.address}</td>
                    <td>{item.port}</td>
                    <td>
                      <StatusBadge status={aggregateStatus([item])} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function ConnectionTable({
  title,
  io,
  onIoChange,
  onReject,
  connections,
  columns,
  cells,
  onEdit,
  onDelete,
}: {
  title: string;
  io: IoData;
  onIoChange: (next: IoData, message: string) => void;
  onReject: (message: string) => void;
  connections: readonly ModbusConnection[];
  columns: readonly string[];
  cells: (item: ModbusConnection) => string[];
  onEdit: (item: ModbusConnection) => void;
  onDelete: (item: ModbusConnection) => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  if (connections.length === 0) return null;
  const modulesOf = (id: string) =>
    io.modules.filter((module) => module.connectionId === id);
  const span = columns.length + 3;
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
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
                      {modulesOf(item.id).length} 個{open ? ' ▲' : ' ▼'}
                    </button>
                  </td>
                  <td>
                    <StatusBadge
                      status={aggregateStatus(
                        modulesOf(item.id).map((module) => {
                          const status = moduleStatus(module, io);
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
                      <ModulePanel
                        connectionId={item.id}
                        transport={item.transport}
                        data={io}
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
    </section>
  );
}
