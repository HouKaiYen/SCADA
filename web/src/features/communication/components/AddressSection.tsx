import { useState } from 'react';
import {
  addressRef,
  areaNames,
  formatRef,
  generateProtocolRange,
  generateRange,
  isBacnet,
  mergeAddresses,
  parseImport,
  sortAddresses,
  type AddressSource,
  type ModbusArea,
} from '../model/address';
import type { AddressUsage } from '../model/address-usage';
import { generateObjects, parseObjectImport } from '../model/bacnet';
import { objectTypeOf } from '../model/bacnet-objects';
import type { CommunicationData } from '../model/communication-data';
import { useModuleReadings } from './DiagnosticReadings';
import { ObjectRangeForm } from './ObjectRangeForm';
import { RawValueCell } from './RawValueCell';
import './address.css';

type Method = 'range' | 'import';

/** 模組的原始通訊位址清單（位元或 16 位元暫存器），或 BACnet 設備的物件清單。 */
export function AddressSection({
  module,
  data,
  usage,
  onChange,
  onReject,
}: {
  module: AddressSource;
  data: CommunicationData;
  /** 位址被點位使用的情形，由頁面提供 */
  usage: AddressUsage;
  onChange: (next: CommunicationData, message: string) => void;
  /** 操作被拒，資料不變 */
  onReject: (message: string) => void;
}) {
  const [method, setMethod] = useState<Method>('range');
  const [error, setError] = useState('');
  const bacnet = isBacnet(module);
  const noun = bacnet ? '物件' : '位址';
  const addresses = sortAddresses(
    data.addresses.filter((item) => item.moduleId === module.id),
  );
  const raw = useModuleReadings(bacnet ? null : module.id);

  function add(list: Parameters<typeof mergeAddresses>[1], extra = '') {
    const result = mergeAddresses(data.addresses, list, () =>
      crypto.randomUUID(),
    );
    setError('');
    onChange(
      { ...data, addresses: result.addresses },
      `「${module.name}」新增 ${result.added} 個${noun}` +
        (result.skipped ? `，略過 ${result.skipped} 個已存在的${noun}` : '') +
        extra +
        '。',
    );
  }

  return (
    <div className="address-panel">
      <div
        className="address-methods"
        role="tablist"
        aria-label={`新增${noun}方式`}
      >
        {(
          [
            ['range', `加入${noun}範圍`],
            ['import', '匯入 CSV／貼上'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={method === key}
            onClick={() => {
              setMethod(key);
              setError('');
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="address-method-body" role="tabpanel">
        {method === 'range' && bacnet && (
          <ObjectRangeForm
            onSubmit={(area, from, to, note) => {
              const result = generateObjects(module.id, area, from, to, note);
              if (result.ok) add(result.addresses);
              else setError(result.error);
            }}
          />
        )}
        {method === 'range' && !bacnet && (
          <RangeForm
            onSubmit={(from, to, note, area) => {
              const result = area
                ? generateProtocolRange(module.id, area, from, to, note)
                : generateRange(module.id, from, to, note);
              if (result.ok) add(result.addresses);
              else setError(result.error);
            }}
          />
        )}
        {method === 'import' && (
          <ImportForm
            bacnet={bacnet}
            onSubmit={(text) => {
              const result = (bacnet ? parseObjectImport : parseImport)(
                module.id,
                text,
              );
              if (result.addresses.length === 0 && result.errors.length === 0) {
                setError('沒有可匯入的資料');
                return;
              }
              add(
                result.addresses,
                result.errors.length
                  ? `；${result.errors.length} 列有誤未匯入（${result.errors
                      .slice(0, 3)
                      .map((item) => `第 ${item.line} 列：${item.message}`)
                      .join('；')}${result.errors.length > 3 ? '…' : ''}）`
                  : '',
              );
            }}
          />
        )}
        {error && <p className="field-error">{error}</p>}
      </div>

      {bacnet ? (
        <p className="hint address-read-hint">
          BACnet 物件讀值尚未接上伺服器。
        </p>
      ) : (
        <p className="hint address-read-hint">
          展開時讀取所有位址（含未使用）供試機對照，不存歷史、不計點位額度；
          {raw.readAt
            ? `上次讀取 ${new Date(raw.readAt).toLocaleTimeString('zh-TW', { hour12: false })}（值有變化時更新）`
            : raw.loading
              ? '讀取中…'
              : '尚未讀取'}
          。暫存器移過或按 Tab 可看各型別換算
          {raw.paused && '。同時展開超過 4 個模組，此表暫停即時更新'}
        </p>
      )}
      {raw.error && (
        <p className="field-error" role="alert">
          無法讀取原始值：{raw.error.message}{' '}
          <button type="button" className="link-button" onClick={raw.retry}>
            重試
          </button>
        </p>
      )}
      <div className="address-table-scroll">
        <table className="address-table">
          <thead>
            <tr>
              <th scope="col">{noun}</th>
              <th scope="col">備註</th>
              <th scope="col">原始值</th>
              <th scope="col">使用情形</th>
              <th scope="col">
                <span className="visually-hidden">操作</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {addresses.length === 0 && (
              <tr>
                <td colSpan={5}>尚未建立{noun}，請用上方任一方式新增。</td>
              </tr>
            )}
            {addresses.map((item) => {
              const users = usage.usersOf(item.id);
              return (
                <tr key={item.id}>
                  <th scope="row">
                    {addressRef(item)}
                    {bacnet && (
                      <small className="point-sub">
                        {objectTypeOf(item.area)?.name}
                      </small>
                    )}
                  </th>
                  <td>
                    <input
                      aria-label={`${addressRef(item)} 備註`}
                      value={item.note}
                      onChange={(event) =>
                        onChange(
                          {
                            ...data,
                            addresses: data.addresses.map((a) =>
                              a.id === item.id
                                ? { ...a, note: event.target.value }
                                : a,
                            ),
                          },
                          '',
                        )
                      }
                    />
                  </td>
                  <td>
                    <RawValueCell
                      address={item}
                      addresses={addresses}
                      readings={raw.readings}
                      used={usage.decodesOf(item.id)}
                    />
                  </td>
                  <td>
                    {users.length === 0 ? (
                      <span className="unassigned">未使用</span>
                    ) : (
                      users.join('、')
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => {
                        if (users.length > 0) {
                          onReject(
                            `${addressRef(item)} 已被點位使用，請先在 ③ 移除點位。`,
                          );
                          return;
                        }
                        onChange(
                          {
                            ...data,
                            addresses: data.addresses.filter(
                              (a) => a.id !== item.id,
                            ),
                          },
                          `已刪除 ${addressRef(item)}。`,
                        );
                      }}
                    >
                      刪除
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RangeForm({
  onSubmit,
}: {
  /** area 有值時 from、to 為協定位址（自 0 起） */
  onSubmit: (from: string, to: string, note: string, area?: ModbusArea) => void;
}) {
  const [format, setFormat] = useState<'ref' | 'protocol'>('ref');
  const [area, setArea] = useState<ModbusArea>('holdingRegister');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const protocol = format === 'protocol';
  const start = Number(from);
  const preview =
    protocol && /^\d+$/.test(from.trim()) && start <= 65535
      ? `＝ 參考位址 ${formatRef(area, start)}${
          /^\d+$/.test(to.trim()) && Number(to) <= 65535
            ? `–${formatRef(area, Number(to))}`
            : ''
        }`
      : '';
  return (
    <div className="method-form">
      <label>
        位址格式
        <select
          aria-label="位址格式"
          value={format}
          onChange={(event) =>
            setFormat(event.target.value as 'ref' | 'protocol')
          }
        >
          <option value="ref">參考位址（00001、40001）</option>
          <option value="protocol">協定位址（自 0 起，選區段）</option>
        </select>
      </label>
      {protocol && (
        <label>
          區段
          <select
            aria-label="區段"
            value={area}
            onChange={(event) => setArea(event.target.value as ModbusArea)}
          >
            {(Object.keys(areaNames) as ModbusArea[]).map((item) => (
              <option key={item} value={item}>
                {areaNames[item]}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        起始位址
        <input
          value={from}
          inputMode={protocol ? 'numeric' : undefined}
          placeholder={protocol ? '0' : '00017'}
          onChange={(event) => setFrom(event.target.value)}
        />
      </label>
      <label>
        結束位址
        <input
          value={to}
          inputMode={protocol ? 'numeric' : undefined}
          placeholder={
            protocol ? '7（單一位址可留空）' : '00022（單一位址可留空）'
          }
          onChange={(event) => setTo(event.target.value)}
        />
      </label>
      <label>
        備註（單一位址時）
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button
        type="button"
        className="primary"
        onClick={() => onSubmit(from, to, note, protocol ? area : undefined)}
      >
        加入
      </button>
      {preview && <p className="hint">{preview}</p>}
      <p className="hint">
        {protocol
          ? '協定位址是 Modbus 封包中的位址，自 0 起算；廠商文件寫「位址 0x0001」或「Starting Address 1」時填 1，系統換算為參考位址（例如 Coil 1＝00002）。'
          : '使用 Modbus 參考位址：0xxxx＝Coil、1xxxx＝Discrete Input、3xxxx＝Input Register、4xxxx＝Holding Register，超過 9999 時用 6 碼（例如 410001）。每個位址是一個位元或一個 16 位元暫存器，資料型別在 ③ 解碼時設定。'}
      </p>
    </div>
  );
}

function ImportForm({
  bacnet,
  onSubmit,
}: {
  bacnet: boolean;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  return (
    <div className="method-import">
      <label>
        貼上點表（可直接從 Excel 複製）或選擇 CSV 檔
        <textarea
          rows={6}
          value={text}
          placeholder={
            bacnet
              ? '物件,備註\nBI-1,運轉狀態\nAI-1,出水溫度\nAV-1,溫度設定'
              : '位址,備註\n00001,DI 1\n00017,DO 1\n40001,電流 L'
          }
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="method-import-actions">
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          aria-label="選擇 CSV 檔"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (file) setText(await file.text());
          }}
        />
        <button
          type="button"
          className="primary"
          disabled={text.trim() === ''}
          onClick={() => onSubmit(text)}
        >
          匯入
        </button>
      </div>
      <p className="hint">
        {bacnet
          ? '欄位：物件（AI-1、AI:1、analog-input 1 皆可）、備註（選填）。'
          : '欄位：位址（00001／10001／30001／40001 格式）、備註（選填）。'}
        第一列若為標題會自動略過。
      </p>
    </div>
  );
}
