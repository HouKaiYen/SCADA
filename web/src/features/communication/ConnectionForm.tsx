import { useState, type ReactNode } from 'react';
import {
  baudRates,
  toDraft,
  validateConnection,
  type ConnectionDraft,
  type ConnectionErrors,
  type ModbusConnection,
} from './communication';

/** 新增或編輯 Modbus 連線；編輯時類型固定。 */
export function ConnectionForm({
  connections,
  original,
  onSubmit,
  onCancel,
}: {
  connections: readonly ModbusConnection[];
  original?: ModbusConnection;
  onSubmit: (draft: ConnectionDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(original));
  const [errors, setErrors] = useState<ConnectionErrors>({});
  const editing = original !== undefined;

  function set<K extends keyof ConnectionDraft>(key: K, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function field(key: keyof ConnectionDraft, label: string, input: ReactNode) {
    return (
      <label className="connection-field">
        <span>{label}</span>
        {input}
        {errors[key] && (
          <span className="field-error" id={`connection-${key}-error`}>
            {errors[key]}
          </span>
        )}
      </label>
    );
  }

  const describedBy = (key: keyof ConnectionDraft) =>
    errors[key] ? `connection-${key}-error` : undefined;

  return (
    <form
      className="panel connection-form"
      aria-label={editing ? `編輯 ${original.name}` : '新增連線'}
      onSubmit={(event) => {
        event.preventDefault();
        const next = validateConnection(draft, connections, original);
        setErrors(next);
        if (Object.keys(next).length === 0) onSubmit(draft);
      }}
    >
      <h3>{editing ? `編輯「${original.name}」` : '新增連線'}</h3>
      {editing && original.devices.length > 0 && (
        <p className="hint">
          此連線有 {original.devices.length} 台設備，修改參數會影響它們的通訊。
        </p>
      )}

      <fieldset className="connection-type" disabled={editing}>
        <legend>通訊類型</legend>
        <label className="check-row">
          <input
            type="radio"
            name="transport"
            checked={draft.transport === 'tcp'}
            onChange={() => set('transport', 'tcp')}
          />
          Modbus TCP（閘道或 TCP 設備）
        </label>
        <label className="check-row">
          <input
            type="radio"
            name="transport"
            checked={draft.transport === 'rtu'}
            onChange={() => set('transport', 'rtu')}
          />
          Modbus RTU 匯流排（RS-485）
        </label>
        {editing && <small className="hint">建立後不可變更通訊類型。</small>}
      </fieldset>

      <div className="connection-fields">
        {field(
          'name',
          '盤名',
          <input
            value={draft.name}
            placeholder="例如 B1 弱電盤"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy('name')}
            onChange={(event) => set('name', event.target.value)}
          />,
        )}
        {draft.transport === 'tcp' ? (
          <>
            <p className="hint connection-fields-hint">
              透過閘道連線時填閘道的 IP；直連的 Modbus TCP IO 模組填模組本身的
              IP，設備的 Unit ID 於 ③ 設定。
            </p>
            {field(
              'host',
              '主機',
              <input
                value={draft.host}
                placeholder="192.168.10.20"
                aria-invalid={errors.host ? true : undefined}
                aria-describedby={describedBy('host')}
                onChange={(event) => set('host', event.target.value)}
              />,
            )}
            {field(
              'port',
              '連接埠',
              <input
                inputMode="numeric"
                value={draft.port}
                aria-invalid={errors.port ? true : undefined}
                aria-describedby={describedBy('port')}
                onChange={(event) => set('port', event.target.value)}
              />,
            )}
          </>
        ) : (
          <>
            {field(
              'serialPort',
              '序列埠',
              <input
                value={draft.serialPort}
                placeholder="COM3"
                aria-invalid={errors.serialPort ? true : undefined}
                aria-describedby={describedBy('serialPort')}
                onChange={(event) => set('serialPort', event.target.value)}
              />,
            )}
            {field(
              'baudRate',
              '鮑率',
              <select
                value={draft.baudRate}
                aria-describedby={describedBy('baudRate')}
                onChange={(event) => set('baudRate', event.target.value)}
              >
                {baudRates.map((rate) => (
                  <option key={rate}>{rate}</option>
                ))}
              </select>,
            )}
            <label className="connection-field">
              <span>資料位元</span>
              <input value="8" disabled />
            </label>
            {field(
              'parity',
              '同位元',
              <select
                value={draft.parity}
                onChange={(event) => set('parity', event.target.value)}
              >
                <option value="none">無（N）</option>
                <option value="even">偶（E）</option>
                <option value="odd">奇（O）</option>
              </select>,
            )}
            {field(
              'stopBits',
              '停止位元',
              <select
                value={draft.stopBits}
                onChange={(event) => set('stopBits', event.target.value)}
              >
                <option value="1">1</option>
                <option value="2">2</option>
              </select>,
            )}
          </>
        )}
      </div>

      <div className="connection-actions">
        <button className="primary">{editing ? '儲存變更' : '新增連線'}</button>
        <button type="button" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  );
}
