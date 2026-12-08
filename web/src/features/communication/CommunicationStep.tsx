import { useState } from 'react';
import {
  aggregateStatus,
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
import { ConnectionForm } from './ConnectionForm';
import './communication.css';

const statusLabels: Record<LinkStatus, { icon: string; text: string }> = {
  online: { icon: '●', text: '正常' },
  partial: { icon: '◐', text: '部分中斷' },
  offline: { icon: '✕', text: '中斷' },
  noData: { icon: '○', text: '無資料' },
};

function StatusBadge({ status }: { status: LinkStatus }) {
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
  const bacnet: readonly BacnetEndpoint[] = demoBacnetEndpoints;

  function commit(next: ModbusConnection[], text: string) {
    setConnections(next);
    saveConnections(next);
    setEditing(undefined);
    setMessage(text);
  }

  function remove(connection: ModbusConnection) {
    if (connection.devices.length > 0) {
      setMessage(
        `「${connection.name}」仍有 ${connection.devices.length} 台設備使用，請先在 ③ 設備與點位移除或改掛後再刪除。`,
      );
      return;
    }
    if (!window.confirm(`確定刪除「${connection.name}」？`)) return;
    commit(
      connections.filter((item) => item.id !== connection.id),
      `已刪除「${connection.name}」。`,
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
          在這裡建立 Modbus 通訊通道；設備的站號（Unit ID）與 BACnet/IP 位址於 ③
          設備與點位設定。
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
              commit(
                connections.map((item) =>
                  item.id === original.id
                    ? toConnection(draft, original.id, original.devices)
                    : item,
                ),
                `已更新「${draft.name.trim()}」。`,
              );
            } else {
              commit(
                [...connections, toConnection(draft, crypto.randomUUID())],
                `已新增「${draft.name.trim()}」。`,
              );
            }
          }}
        />
      )}

      <output className="communication-message" aria-live="polite">
        {message}
      </output>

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
        connections={tcp}
        columns={['主機', '連接埠']}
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
  connections,
  columns,
  cells,
  onEdit,
  onDelete,
}: {
  title: string;
  connections: readonly ModbusConnection[];
  columns: readonly string[];
  cells: (item: ModbusConnection) => string[];
  onEdit: (item: ModbusConnection) => void;
  onDelete: (item: ModbusConnection) => void;
}) {
  const [expanded, setExpanded] = useState<string>();
  if (connections.length === 0) return null;
  const span = columns.length + 4;
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      <div className="table-scroll">
        <table className="connection-table">
          <thead>
            <tr>
              <th scope="col">盤名</th>
              {columns.map((column) => (
                <th scope="col" key={column}>
                  {column}
                </th>
              ))}
              <th scope="col">設備</th>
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
                  <th scope="row">{item.name}</th>
                  {cells(item).map((cell, index) => (
                    <td key={columns[index]}>{cell}</td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      aria-expanded={open}
                      aria-controls={`devices-${item.id}`}
                      disabled={item.devices.length === 0}
                      onClick={() => setExpanded(open ? undefined : item.id)}
                    >
                      {item.devices.length} 台
                      {item.devices.length > 0 && (open ? ' ▲' : ' ▼')}
                    </button>
                  </td>
                  <td>
                    <StatusBadge status={aggregateStatus(item.devices)} />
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
                  <tr key={`${item.id}-devices`} id={`devices-${item.id}`}>
                    <td colSpan={span} className="attached-devices">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Unit ID</th>
                            <th scope="col">設備</th>
                            <th scope="col">點位</th>
                            <th scope="col">通訊狀態</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...item.devices]
                            .sort((a, b) => a.unitId - b.unitId)
                            .map((device) => (
                              <tr key={device.id}>
                                <td>{device.unitId}</td>
                                <th scope="row">{device.name}</th>
                                <td>{device.good + device.lost}</td>
                                <td>
                                  <StatusBadge
                                    status={aggregateStatus([device])}
                                  />
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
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
