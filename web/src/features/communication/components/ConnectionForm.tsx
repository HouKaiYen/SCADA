import { Dialog, PageSave } from '@/shared/ui';
import { useState, type ReactNode } from 'react';
import './communication.css';
import { CommunicationEditActions } from './CommunicationEditActions';
import {
  useCommunicationEdit,
  type ReportSaveError,
} from './use-communication-edit';
import {
  baudRates,
  connectionLabel,
  toDraft,
  validateConnection,
  withTransport,
  type ConnectionDraft,
  type ConnectionErrors,
  type ModbusConnection,
} from '../model/communication';

/** 新增或編輯 Modbus 連線；編輯時類型固定。 */
export function ConnectionForm({
  connections,
  original,
  transport,
  onSubmit,
  onCancel,
}: {
  connections: readonly ModbusConnection[];
  original?: ModbusConnection;
  /** 新增時已選好的通訊類型（由「新增連線」選擇），不再顯示類型選項 */
  transport?: 'tcp' | 'rtu';
  onSubmit: (
    draft: ConnectionDraft,
    reportError?: ReportSaveError,
  ) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() =>
    original ? toDraft(original) : withTransport(toDraft(), transport ?? 'tcp'),
  );
  const [errors, setErrors] = useState<ConnectionErrors>({});
  const editing = original !== undefined;
  const edit = useCommunicationEdit();
  const transportName =
    draft.transport === 'tcp' ? 'Modbus TCP' : 'Modbus RTU 匯流排';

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

  const form = (
    <form
      className="connection-form"
      aria-label={editing ? `編輯 ${connectionLabel(original)}` : '新增連線'}
      onSubmit={(event) => {
        event.preventDefault();
        const next = validateConnection(draft, connections, original);
        setErrors(next);
        if (Object.keys(next).length > 0) return;
        if (editing) {
          void edit.save(event.currentTarget, (reportError) =>
            onSubmit(draft, reportError),
          );
        } else {
          void onSubmit(draft);
        }
      }}
    >
      {!editing && <h3>新增 {transportName}</h3>}
      {editing && original.devices.length > 0 && (
        <p className="hint">
          此連線有 {original.devices.length} 台設備，修改參數會影響它們的通訊。
        </p>
      )}

      <div className="connection-form-body" inert={edit.saving}>
        <div className="connection-fields">
          {draft.transport === 'tcp' ? (
            <>
              <p className="hint connection-fields-hint">
                透過閘道連線時填閘道的 IP；直連的 Modbus TCP IO 模組填模組本身的
                IP，設備的 Unit ID 於 ③ 設定。
              </p>
              {field(
                'host',
                'IP',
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

        <details
          className="connection-advanced"
          open={
            errors.timeoutMs !== undefined ||
            errors.retries !== undefined ||
            errors.roundPauseMs !== undefined ||
            errors.retryAfterSeconds !== undefined ||
            errors.requestPauseMs !== undefined
          }
        >
          <summary>進階：逾時、重試與間隔</summary>
          <p className="hint">
            同一連線下的模組共用。設備回應慢或經過慢速閘道時調高逾時；判定中斷的時間約為逾時
            ×（重試＋1）。
          </p>
          <p className="hint">
            系統會持續讀取：全部位址讀完一輪後，休息「每輪間隔」再讀下一輪，0
            為立即再讀。設備來不及回應時調大。
          </p>
          <p className="hint">
            同線有設備斷線時會先跳過它，隔「斷線後多久再試」再確認，不拖慢其他設備。設備連續詢問時會漏回應，才需要調大「每次詢問間隔」。
          </p>
          <div className="connection-fields">
            {field(
              'timeoutMs',
              '逾時（毫秒）',
              <input
                inputMode="numeric"
                value={draft.timeoutMs}
                aria-invalid={errors.timeoutMs ? true : undefined}
                aria-describedby={describedBy('timeoutMs')}
                onChange={(event) => set('timeoutMs', event.target.value)}
              />,
            )}
            {field(
              'retries',
              '重試次數',
              <input
                inputMode="numeric"
                value={draft.retries}
                aria-invalid={errors.retries ? true : undefined}
                aria-describedby={describedBy('retries')}
                onChange={(event) => set('retries', event.target.value)}
              />,
            )}
            {field(
              'roundPauseMs',
              '每輪間隔（毫秒）',
              <input
                inputMode="numeric"
                value={draft.roundPauseMs}
                aria-invalid={errors.roundPauseMs ? true : undefined}
                aria-describedby={describedBy('roundPauseMs')}
                onChange={(event) => set('roundPauseMs', event.target.value)}
              />,
            )}
            {field(
              'retryAfterSeconds',
              '斷線後多久再試（秒）',
              <input
                inputMode="numeric"
                value={draft.retryAfterSeconds}
                aria-invalid={errors.retryAfterSeconds ? true : undefined}
                aria-describedby={describedBy('retryAfterSeconds')}
                onChange={(event) =>
                  set('retryAfterSeconds', event.target.value)
                }
              />,
            )}
            {field(
              'requestPauseMs',
              '每次詢問間隔（毫秒）',
              <input
                inputMode="numeric"
                value={draft.requestPauseMs}
                aria-invalid={errors.requestPauseMs ? true : undefined}
                aria-describedby={describedBy('requestPauseMs')}
                onChange={(event) => set('requestPauseMs', event.target.value)}
              />,
            )}
          </div>
        </details>
      </div>

      {editing ? (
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
      title={`編輯 ${transportName}「${connectionLabel(original)}」`}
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
