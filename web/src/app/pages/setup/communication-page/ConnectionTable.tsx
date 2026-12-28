import { useState, type ReactNode } from 'react';
import {
  aggregateStatus,
  countsOf,
  ModuleSection,
  modulesOf,
  moduleStatus,
  type AddressUsage,
  type CommunicationData,
  type ModbusConnection,
  type NewModuleProps,
} from '@/features/communication';
import { StatusBadge } from '@/shared/ui';

/** 一種傳輸方式的連線表格，可展開各連線的通訊模組。 */
export function ConnectionTable({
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
  editingId,
  startId,
  renderNewModule,
  moduleActions,
}: {
  title: string;
  /** 此類連線的新增或編輯表單 */
  form?: ReactNode;
  /** 編輯中的連線，表單展開在它的下方；新增時表單在表格上方 */
  editingId?: string;
  io: CommunicationData;
  usage: AddressUsage;
  onIoChange: (next: CommunicationData, message: string) => Promise<boolean>;
  onReject: (message: string) => void;
  connections: readonly ModbusConnection[];
  columns: readonly string[];
  cells: (item: ModbusConnection) => string[];
  onEdit: (item: ModbusConnection) => void;
  onDelete: (item: ModbusConnection) => void;
  /** 剛新增的連線：一開始就展開並打開新增模組的表單 */
  startId?: string;
  /** 模組列另外的操作 */
  moduleActions: (moduleId: string) => ReactNode;
  /** 某條連線的新增模組表單 */
  renderNewModule: (
    connection: ModbusConnection,
    props: NewModuleProps,
  ) => ReactNode;
}) {
  const [expanded, setExpanded] = useState(startId);
  // 收合後再展開時，不再自動打開新增表單
  const [starting, setStarting] = useState(startId);
  if (connections.length === 0 && !form) return null;
  const span = columns.length + 3;
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      {editingId === undefined && form}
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
                        onClick={() => {
                          setExpanded(open ? undefined : item.id);
                          setStarting(undefined);
                        }}
                      >
                        {modulesOf(io.modules, item.id).length} 個
                        {open ? ' ▲' : ' ▼'}
                      </button>
                    </td>
                    <td>
                      <StatusBadge
                        status={aggregateStatus(
                          modulesOf(io.modules, item.id).map((module) =>
                            countsOf(moduleStatus(module, usage)),
                          ),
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
                  form && editingId === item.id && (
                    <tr key={`${item.id}-form`}>
                      <td colSpan={span}>{form}</td>
                    </tr>
                  ),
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
                          startNew={starting === item.id}
                          renderNew={(props) => renderNewModule(item, props)}
                          renderActions={moduleActions}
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
