import { useState } from 'react';
import { objectTypes, type BacnetArea } from '../model/bacnet-objects';
import './address.css';

/** 選擇 BACnet 物件類型並輸入編號範圍。 */
export function ObjectRangeForm({
  onSubmit,
}: {
  onSubmit: (area: BacnetArea, from: string, to: string, note: string) => void;
}) {
  const [area, setArea] = useState<BacnetArea>('binaryInput');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const type = objectTypes.find((item) => item.area === area);
  return (
    <div className="method-form">
      <label>
        物件類型
        <select
          value={area}
          onChange={(event) => setArea(event.target.value as BacnetArea)}
        >
          {objectTypes.map((item) => (
            <option key={item.area} value={item.area}>
              {item.code}｜{item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        起始編號
        <input
          value={from}
          inputMode="numeric"
          placeholder="1"
          onChange={(event) => setFrom(event.target.value)}
        />
      </label>
      <label>
        結束編號
        <input
          value={to}
          inputMode="numeric"
          placeholder="16（單一物件可留空）"
          onChange={(event) => setTo(event.target.value)}
        />
      </label>
      <label>
        備註（單一物件時）
        <input value={note} onChange={(event) => setNote(event.target.value)} />
      </label>
      <button
        type="button"
        className="primary"
        onClick={() => onSubmit(area, from, to, note)}
      >
        加入
      </button>
      <p className="hint">
        {type?.code}（{type?.name}）：{type?.usage}，
        {type?.writable ? '可讀取與控制' : '只能讀取'}
        。編號（Instance）依廠商點表填寫。
      </p>
    </div>
  );
}
