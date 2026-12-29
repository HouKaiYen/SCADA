import { useState } from 'react';
import { areaNames, formatRef, type ModbusArea } from '../model/address';

/** 以起訖位址加入一段 Modbus 位址。 */
export function AddressRangeForm({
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
    <form
      className="method-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(from, to, note, protocol ? area : undefined);
      }}
    >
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
        結束位址（選填）
        <input
          value={to}
          inputMode={protocol ? 'numeric' : undefined}
          placeholder={protocol ? '7' : '00022'}
          onChange={(event) => setTo(event.target.value)}
        />
      </label>
      <label>
        備註（單一位址時）
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button className="primary">加入</button>
      {preview && <p className="hint">{preview}</p>}
      <details className="address-format-help">
        <summary>位址格式說明</summary>
        <p className="hint">
          {protocol
            ? '協定位址是 Modbus 封包中的位址，自 0 起算；廠商文件寫「位址 0x0001」或「Starting Address 1」時填 1，系統換算為參考位址（例如 Coil 1＝00002）。'
            : '使用 Modbus 參考位址：0xxxx＝Coil、1xxxx＝Discrete Input、3xxxx＝Input Register、4xxxx＝Holding Register，超過 9999 時用 6 碼（例如 410001）。每個位址是一個位元或一個 16 位元暫存器，資料型別在 ③ 解碼時設定。'}
        </p>
      </details>
    </form>
  );
}
