import type { IconKind } from '@/shared/floor-plan';
import type { Decoding } from '@/features/equipment/model/equipment';
import { CodeRows } from './CodeRows';

type BitFieldDecode = Extract<Decoding, { kind: 'bitField' }>;

/** 位元欄位的解碼設定：起始位元、位元數與是否以代碼對照顯示。 */
export function BitFieldFields({
  decode,
  onChange,
  iconFallback,
}: {
  decode: BitFieldDecode;
  iconFallback?: IconKind;
  onChange: (decode: BitFieldDecode) => void;
}) {
  const maxLength = 16 - decode.startBit;
  const end = decode.startBit + decode.length - 1;
  const useCodes = decode.codes.length > 0;
  const allCodes = (length: number) =>
    length <= 3
      ? Array.from({ length: 2 ** length }, (_, code) => ({
          code: String(code),
          text: '',
        }))
      : [{ code: '0', text: '' }];
  return (
    <>
      <div className="field-pair">
        <label>
          起始位元
          <select
            value={decode.startBit}
            onChange={(event) => {
              const startBit = Number(event.target.value);
              onChange({
                ...decode,
                startBit,
                length: Math.min(decode.length, 16 - startBit),
              });
            }}
          >
            {Array.from({ length: 16 }, (_, bit) => (
              <option key={bit} value={bit}>
                {bit}
              </option>
            ))}
          </select>
        </label>
        <label>
          位元數
          <select
            value={decode.length}
            onChange={(event) =>
              onChange({ ...decode, length: Number(event.target.value) })
            }
          >
            {Array.from({ length: maxLength }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="hint">
        讀取位元 {decode.startBit}–{end}，值為 0–{2 ** decode.length - 1}
        。例如消防迴路每 2 位元一個狀態、電梯模式為位元 11 起 5 位元。
      </p>
      <label className="check-row">
        <input
          type="checkbox"
          checked={useCodes}
          onChange={(event) =>
            onChange({
              ...decode,
              codes: event.target.checked ? allCodes(decode.length) : [],
            })
          }
        />
        以代碼對照顯示
      </label>
      {useCodes && (
        <CodeRows
          codes={decode.codes}
          radix={decode.codeRadix ?? 10}
          onChange={(codes) => onChange({ ...decode, codes })}
          onRadixChange={(codeRadix) => onChange({ ...decode, codeRadix })}
          iconFallback={iconFallback}
        />
      )}
    </>
  );
}
