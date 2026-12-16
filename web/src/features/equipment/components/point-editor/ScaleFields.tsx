import { useState } from 'react';
import {
  addressRef,
  isBcd,
  isRegister,
  sortAddresses,
  type Address,
  decodeBcd,
  decodeNumber,
  parseRawValue,
  rawHex,
} from '@/features/communication';
import {
  type EquipmentData,
  type NumberDecoding,
} from '@/features/equipment/model/equipment';
import '../equipment.css';

/** 數值解碼的小數位、倍率與無效值：小數位與倍率可為固定值或取自另一個通訊位址，並提供試算。 */
export function ScaleFields({
  decode,
  address,
  data,
  unit,
  onChange,
}: {
  decode: NumberDecoding;
  address: Address;
  data: EquipmentData;
  unit: string;
  onChange: (values: Partial<NumberDecoding>) => void;
}) {
  const [raw, setRaw] = useState('1234');
  const [decimalsValue, setDecimalsValue] = useState('2');
  const [multiplierValue, setMultiplierValue] = useState('1');
  const [invalidDraft, setInvalidDraft] = useState<string>();

  // 同模組的暫存器排在前面，其他模組依序在後
  const registers = sortAddresses(
    data.addresses.filter((item) => isRegister(item.area)),
  ).sort(
    (a, b) =>
      Number(b.moduleId === address.moduleId) -
      Number(a.moduleId === address.moduleId),
  );
  const moduleName = (id: string) =>
    data.modules.find((item) => item.id === id)?.name ?? '';

  const sourceSelect = (
    value: string | undefined,
    label: string,
    onSelect: (id: string) => void,
  ) => (
    <select
      aria-label={`${label}來源位址`}
      value={value ?? ''}
      onChange={(event) => onSelect(event.target.value)}
    >
      <option value="" disabled>
        （選擇位址）
      </option>
      {registers.map((item) => (
        <option key={item.id} value={item.id}>
          {item.moduleId === address.moduleId
            ? ''
            : `${moduleName(item.moduleId)}｜`}
          {addressRef(item)}
          {item.note ? `｜${item.note}` : ''}
        </option>
      ))}
    </select>
  );

  const rawValue = parseRawValue(raw);
  const result =
    rawValue === undefined
      ? undefined
      : decodeNumber(rawValue, decode, {
          decimals: Number(decimalsValue),
          multiplier: Number(multiplierValue),
        });
  const reason =
    rawValue === undefined
      ? '原始值須為數字或 0x 開頭的 16 進位'
      : decode.invalidValue !== undefined && rawValue === decode.invalidValue
        ? '等於無效值'
        : isBcd(decode.format) && decodeBcd(rawValue) === undefined
          ? 'BCD 的位數須為 0–9'
          : '小數位須為 −15–15 的整數';
  const formula = [
    isBcd(decode.format) ? 'BCD(原始值)' : '原始值',
    '× 10^(−小數位)',
    decode.multiplierSource && decode.multiplierPower
      ? '× 10^(放大倍率來源)'
      : '× 放大倍率',
  ].join(' ');

  return (
    <div className="scale-fields">
      <div className="scale-row">
        <span className="scale-label">小數位</span>
        <select
          aria-label="小數位取得方式"
          value={decode.decimalsSource === undefined ? 'fixed' : 'source'}
          onChange={(event) =>
            onChange(
              event.target.value === 'fixed'
                ? { decimalsSource: undefined }
                : { decimalsSource: registers[0]?.id },
            )
          }
        >
          <option value="fixed">固定值</option>
          <option value="source">取自位址</option>
        </select>
        {decode.decimalsSource === undefined ? (
          <input
            aria-label="小數位"
            inputMode="numeric"
            value={decode.decimals}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isInteger(value) && value >= -15 && value <= 15)
                onChange({ decimals: value });
            }}
          />
        ) : (
          sourceSelect(decode.decimalsSource, '小數位', (id) =>
            onChange({ decimalsSource: id }),
          )
        )}
      </div>
      <div className="scale-row">
        <span className="scale-label">放大倍率</span>
        <select
          aria-label="放大倍率取得方式"
          value={decode.multiplierSource === undefined ? 'fixed' : 'source'}
          onChange={(event) =>
            onChange(
              event.target.value === 'fixed'
                ? { multiplierSource: undefined }
                : { multiplierSource: registers[0]?.id },
            )
          }
        >
          <option value="fixed">固定值</option>
          <option value="source">取自位址</option>
        </select>
        {decode.multiplierSource === undefined ? (
          <input
            aria-label="放大倍率"
            inputMode="decimal"
            value={decode.multiplier}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (Number.isFinite(value)) onChange({ multiplier: value });
            }}
          />
        ) : (
          sourceSelect(decode.multiplierSource, '放大倍率', (id) =>
            onChange({ multiplierSource: id }),
          )
        )}
      </div>
      {decode.multiplierSource !== undefined && (
        <label className="check-row">
          <input
            type="checkbox"
            checked={decode.multiplierPower === true}
            onChange={(event) =>
              onChange({ multiplierPower: event.target.checked || undefined })
            }
          />
          來源的值為 10 的次方（例如單位代碼 3＝×1000、6＝×1000000）
        </label>
      )}
      <div className="scale-row">
        <span className="scale-label">無效值</span>
        <input
          aria-label="無效值"
          placeholder="例如 0xFFFF（選填）"
          aria-invalid={
            (invalidDraft !== undefined &&
              invalidDraft.trim() !== '' &&
              parseRawValue(invalidDraft) === undefined) ||
            undefined
          }
          value={
            invalidDraft ??
            (decode.invalidValue === undefined
              ? ''
              : rawHex(decode.invalidValue))
          }
          onChange={(event) => {
            const text = event.target.value;
            setInvalidDraft(text);
            if (text.trim() === '') onChange({ invalidValue: undefined });
            else {
              const value = parseRawValue(text);
              if (value !== undefined) onChange({ invalidValue: value });
            }
          }}
          onBlur={() => setInvalidDraft(undefined)}
        />
      </div>
      <p className="hint">
        原始值等於無效值時顯示「—」並視為不可判定，例如水表通訊不良時讀到全 FF。
      </p>

      <details className="scale-test">
        <summary>試算</summary>
        <p className="hint">工程值 ＝ {formula}</p>
        <div className="scale-test-fields">
          <label>
            原始值（可輸入 0x 開頭的 16 進位）
            <input
              inputMode="decimal"
              value={raw}
              onChange={(event) => setRaw(event.target.value)}
            />
          </label>
          {decode.decimalsSource && (
            <label>
              小數位來源的值
              <input
                inputMode="numeric"
                value={decimalsValue}
                onChange={(event) => setDecimalsValue(event.target.value)}
              />
            </label>
          )}
          {decode.multiplierSource && (
            <label>
              {decode.multiplierPower
                ? '放大倍率來源的值（次方）'
                : '放大倍率來源的值'}
              <input
                inputMode="decimal"
                value={multiplierValue}
                onChange={(event) => setMultiplierValue(event.target.value)}
              />
            </label>
          )}
        </div>
        <output className="scale-result" aria-live="polite">
          {result === undefined
            ? `不可判定（${reason}）`
            : `＝ ${Number(result.toPrecision(12))} ${unit}`}
        </output>
      </details>
    </div>
  );
}
