import { useState } from 'react';
import {
  BacnetDevices,
  connectionLabel,
  DiagnosticReadingsProvider,
  formatSerial,
  modulesOf,
  withTiming,
  type ModbusConnection,
  type NewModuleProps,
} from '@/features/communication';
import { DeviceImportDialog, NewModuleForm } from '@/features/device-templates';
import { addressUsage } from '@/features/equipment';
import { confirmAction, StatusBadge, Toast } from '@/shared/ui';
import { ConnectionChoice } from './communication-page/ConnectionChoice';
import { ConnectionTable } from './communication-page/ConnectionTable';
import type { Editing } from './communication-page/editing';
import { ModbusConnectionForm } from './communication-page/ModbusConnectionForm';
import { SaveAsTemplate } from './communication-page/SaveAsTemplate';
import { useCommunicationChanges } from './communication-page/use-communication-changes';

/** 建置流程 ② 通訊連線。 */
export function CommunicationPage() {
  const [editing, setEditing] = useState<Editing>();
  // 按「新增連線」後選擇類型
  const [choosing, setChoosing] = useState(false);
  // 選擇 BACnet/IP 時遞增，讓 BACnet 區塊重新打開新增表單
  const [bacnetNew, setBacnetNew] = useState(0);
  const [importing, setImporting] = useState(false);
  // 剛新增的連線，接著新增它的通訊模組
  const [started, setStarted] = useState<string>();
  const {
    connections,
    io,
    message,
    setMessage,
    rejection,
    closeRejection,
    reject,
    commit,
    changeCommunication,
    imported,
  } = useCommunicationChanges();
  const usage = addressUsage(io);

  async function remove(connection: ModbusConnection) {
    const count = modulesOf(io.modules, connection.id).length;
    if (count > 0) {
      reject(
        `「${connectionLabel(connection)}」底下仍有 ${count} 個通訊模組，請先刪除模組後再刪除連線。`,
      );
      return;
    }
    if (
      !(await confirmAction({
        action: '刪除',
        message: `確定刪除「${connectionLabel(connection)}」？`,
        danger: true,
      }))
    )
      return;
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

  function choose(value: 'tcp' | 'rtu' | 'bacnet') {
    setChoosing(false);
    if (value === 'bacnet') {
      setEditing(undefined);
      setBacnetNew((count) => count + 1);
    } else setEditing({ mode: 'new', transport: value });
  }

  const connectionForm = editing && (
    <ModbusConnectionForm
      editing={editing}
      original={original}
      connections={connections}
      onCancel={() => setEditing(undefined)}
      onSave={async (next, text, addedId, reportError) => {
        const saved = await commit(next, text, reportError);
        if (saved && addedId) {
          setEditing(undefined);
          setStarted(addedId);
        }
        return saved;
      }}
    />
  );

  const newModule = (connection: ModbusConnection, props: NewModuleProps) => (
    <NewModuleForm
      {...props}
      connection={connection}
      connections={connections}
      data={io}
      onImported={imported}
    />
  );

  const moduleActions = (moduleId: string) => {
    const module = io.modules.find((item) => item.id === moduleId);
    return (
      module && <SaveAsTemplate module={module} addresses={io.addresses} />
    );
  };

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
          <ConnectionChoice
            onChoose={choose}
            onCancel={() => setChoosing(false)}
          />
        )}

        {message && (
          <Toast key={message} title={message} onClose={() => setMessage('')} />
        )}

        {rejection && (
          <Toast
            key={rejection.id}
            tone="error"
            title={rejection.text}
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
          key={tcp.some(({ id }) => id === started) ? started : 'tcp'}
          startId={started}
          renderNewModule={newModule}
          moduleActions={moduleActions}
          form={
            editing?.mode === 'new' &&
            editing.transport === 'tcp' &&
            connectionForm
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
          key={rtu.some(({ id }) => id === started) ? started : 'rtu'}
          startId={started}
          renderNewModule={newModule}
          moduleActions={moduleActions}
          form={
            editing?.mode === 'new' &&
            editing.transport === 'rtu' &&
            connectionForm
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
          onChange={(next, reportError) =>
            changeCommunication(next, '', reportError)
          }
          onReject={reject}
          renderStatus={(status) => <StatusBadge status={status} />}
          renderActions={moduleActions}
        />

        {original && connectionForm}

        {importing && (
          <DeviceImportDialog
            connections={connections}
            data={io}
            onCancel={() => setImporting(false)}
            onImported={(text) => {
              setImporting(false);
              void imported(text);
            }}
          />
        )}
      </div>
    </DiagnosticReadingsProvider>
  );
}
