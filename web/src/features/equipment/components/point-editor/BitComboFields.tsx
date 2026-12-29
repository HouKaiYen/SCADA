import { useState } from 'react';
import {
  comboBitsLabel,
  comboCandidates,
  comboValueLabel,
  emptyState,
  maxBits,
  minBits,
  nextComboCode,
  setComboWidth,
} from '@/features/equipment/model/bit-combo';
import { addressRef } from '@/features/communication';
import {
  type CodeState,
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { RemoveButton } from '@/shared/ui';

type ComboDecode = Extract<Point['decode'], { kind: 'bitCombo' }>;

/** 多位元組合的解碼設定：位元數、各位元位址與組合的顯示文字。 */
export function ComboDecodeFields({
  point,
  decode,
  data,
  onChange,
}: {
  point: Point;
  decode: ComboDecode;
  data: EquipmentData;
  onChange: (decode: ComboDecode) => void;
}) {
  // 輸入到一半不合法的組合先暫存，合法後才寫入
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const start = data.addresses.find((item) => item.id === point.addressId);
  const width = decode.otherAddressIds.length + 1;
  // 2–3 個位元預列全部組合；4 個以上由工程人員加入
  const manual = width >= 4;
  const used = decode.states.map((item) => item.code);
  const nextCode = manual ? nextComboCode(used, width) : undefined;
  const patchState = (index: number, values: Partial<CodeState>) =>
    onChange({
      ...decode,
      states: decode.states.map((item, i) =>
        i === index ? { ...item, ...values } : item,
      ),
    });
  const editCode = (index: number, text: string) => {
    const rest = { ...drafts };
    delete rest[index];
    const valid =
      text.length === width &&
      /^[01]+$/.test(text) &&
      !used.some((code, i) => i !== index && code === text);
    if (!valid) setDrafts({ ...rest, [index]: text });
    else {
      setDrafts(rest);
      patchState(index, { code: text });
    }
  };

  return (
    <>
      <label>
        位元數
        <select
          value={width}
          onChange={(event) => {
            setDrafts({});
            const next = setComboWidth(point, data, Number(event.target.value));
            if (next.decode.kind === 'bitCombo') onChange(next.decode);
          }}
        >
          {Array.from(
            { length: maxBits - minBits + 1 },
            (_, index) => minBits + index,
          ).map((count) => (
            <option key={count}>{count}</option>
          ))}
        </select>
      </label>
      <div className="field-pair">
        <label>
          位元 1
          <input value={start ? addressRef(start) : ''} readOnly />
        </label>
        {decode.otherAddressIds.map((id, index) => (
          <label key={index}>
            位元 {index + 2}
            <select
              value={id}
              onChange={(event) =>
                onChange({
                  ...decode,
                  otherAddressIds: decode.otherAddressIds.map((item, i) =>
                    i === index ? event.target.value : item,
                  ),
                })
              }
            >
              <option value="">（請選擇）</option>
              {comboCandidates(point, data, index).map((item) => (
                <option key={item.id} value={item.id}>
                  {addressRef(item)}
                  {item.note ? `｜${item.note}` : ''}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="pair-states">
        {decode.states.map((row, index) =>
          manual ? (
            <div key={index} className="code-row combo-row">
              <input
                aria-label="組合位元"
                aria-invalid={drafts[index] !== undefined || undefined}
                inputMode="numeric"
                value={drafts[index] ?? row.code}
                onChange={(event) => editCode(index, event.target.value)}
              />
              <small>代碼 {parseInt(row.code, 2)}</small>
              <input
                aria-label={`組合 ${row.code} 顯示文字`}
                value={row.text}
                onChange={(event) =>
                  patchState(index, { text: event.target.value })
                }
              />
              <RemoveButton
                label={`移除組合 ${row.code}`}
                disabled={decode.states.length === 1}
                onClick={() => {
                  setDrafts({});
                  onChange({
                    ...decode,
                    states: decode.states.filter((_, i) => i !== index),
                  });
                }}
              />
            </div>
          ) : (
            <label key={row.code} className="pair-state">
              <span>
                <code>{comboValueLabel(row.code)}</code>
                <small>{comboBitsLabel(row.code)}</small>
              </span>
              <input
                aria-label={`組合 ${row.code} 顯示文字`}
                value={row.text}
                onChange={(event) =>
                  patchState(index, { text: event.target.value })
                }
              />
            </label>
          ),
        )}
      </div>
      {manual && (
        <button
          type="button"
          disabled={nextCode === undefined}
          onClick={() =>
            nextCode &&
            onChange({
              ...decode,
              states: [...decode.states, emptyState(nextCode)],
            })
          }
        >
          新增組合
        </button>
      )}
      <p className="hint">
        多個位元合成一個點位（位元 1 為最高位），例如 ATS
        的台電側與發電機側到位回授（選 ATS 圖示會帶入對應狀態），或以 DI
        回報樓層的電梯。沒有列出的組合視為不可判定。
      </p>
    </>
  );
}
