import { useId, useState } from 'react';
import type { IconKind } from '@/shared/floor-plan';
import { IconPicker } from '../IconPicker';
import {
  stateAlarmTexts,
  type PlaceInfo,
} from '@/features/equipment/model/alarm-defaults';
import {
  codeLabel,
  formatCode,
  parseCode,
  type CodeRadix,
} from '@/features/equipment/model/code-radix';
import {
  radixOf,
  type AlarmLevel,
  type CodeState,
  type Decoding,
  type Point,
  onOffCodes,
} from '@/features/equipment/model/equipment';
import { levels } from '@/features/equipment/model/point-shared';

/** 以新的狀態清單取代多狀態解碼的狀態（雙位元組合為 states，其餘為 codes）。 */
export function withStates(
  decode: Decoding,
  states: readonly CodeState[],
): Decoding {
  if (decode.kind === 'bitPair')
    return {
      ...decode,
      // 組合代碼固定為四種，只更新文字與等級
      states: decode.states.map((item) => {
        const row = states.find((state) => state.code === item.code);
        return row ? { ...item, text: row.text, level: row.level } : item;
      }),
    };
  if (decode.kind === 'codeMap' || decode.kind === 'bitField')
    return { ...decode, codes: states };
  return decode;
}

/** 代碼對照表：代碼與顯示文字，可新增與刪除；代碼可用 10 或 16 進位輸入，切換時自動換算。 */
export function CodeRows({
  codes,
  radix,
  firstCode = 0,
  onChange,
  onRadixChange,
  iconFallback,
}: {
  codes: readonly CodeState[];
  /** 代碼未選圖示時沿用的點位圖示；提供時每列可選圖示 */
  iconFallback?: IconKind;
  radix: CodeRadix;
  /** 最小的代碼；BACnet 多狀態物件自 1 起 */
  firstCode?: number;
  onChange: (codes: CodeState[]) => void;
  onRadixChange: (radix: CodeRadix) => void;
}) {
  // 輸入到一半不合法的文字先暫存，合法後才寫入代碼
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const radioName = useId();
  const onName = useId();
  // 兩個代碼時選擇哪個代表開（運轉）
  const pair = onOffCodes(codes);
  const patch = (index: number, values: Partial<CodeState>) =>
    onChange(
      codes.map((item, i) => (i === index ? { ...item, ...values } : item)),
    );
  const editCode = (index: number, text: string) => {
    const code = parseCode(text, radix);
    const rest = { ...drafts };
    delete rest[index];
    if (code === undefined) setDrafts({ ...rest, [index]: text });
    else {
      setDrafts(rest);
      patch(index, { code });
    }
  };
  const nextCode = () => {
    const used = new Set(codes.map((item) => item.code));
    let code = codes.length + firstCode;
    while (used.has(String(code))) code++;
    return String(code);
  };
  return (
    <div className="code-map">
      <div className="code-radix" role="radiogroup" aria-label="代碼進位">
        <span>代碼進位</span>
        {([10, 16] as const).map((value) => (
          <label key={value} className="check-row">
            <input
              type="radio"
              name={radioName}
              checked={radix === value}
              onChange={() => {
                setDrafts({});
                onRadixChange(value);
              }}
            />
            {value === 10 ? '10 進位' : '16 進位'}
          </label>
        ))}
      </div>
      {codes.map((row, index) => (
        <div key={index} className="code-row">
          <input
            aria-label={radix === 16 ? '代碼（16 進位）' : '代碼'}
            aria-invalid={drafts[index] !== undefined || undefined}
            inputMode={radix === 16 ? 'text' : 'numeric'}
            value={drafts[index] ?? formatCode(row.code, radix)}
            onChange={(event) => editCode(index, event.target.value)}
          />
          <input
            aria-label="顯示文字"
            placeholder="顯示文字"
            value={row.text}
            onChange={(event) => patch(index, { text: event.target.value })}
          />
          {pair && (
            <label
              className="code-on"
              title="此代碼代表開（運轉）；控制開關切到開時寫入此代碼"
            >
              <input
                type="radio"
                name={onName}
                checked={pair.on === row}
                onChange={() =>
                  onChange(
                    codes.map((item, i) => ({
                      ...item,
                      on: i === index || undefined,
                    })),
                  )
                }
              />
              開
            </label>
          )}
          {iconFallback && (
            <IconPicker
              compact
              label={`代碼 ${formatCode(row.code, radix)} 的圖示`}
              value={row.icon}
              state={row.icon ? row.iconState : undefined}
              splitStates
              fallback={iconFallback}
              onChange={(icon, iconState) => patch(index, { icon, iconState })}
            />
          )}
          <button
            type="button"
            aria-label="刪除代碼"
            onClick={() => {
              setDrafts({});
              onChange(codes.filter((_, i) => i !== index));
            }}
          >
            ✕
          </button>
        </div>
      ))}
      {Object.keys(drafts).length > 0 && (
        <p className="field-error">
          {radix === 16
            ? '代碼須為 16 進位（0–9、A–F，可加 0x）'
            : '代碼須為 0 以上的整數'}
        </p>
      )}
      <button
        type="button"
        className="link-button"
        onClick={() => onChange([...codes, { code: nextCode(), text: '' }])}
      >
        ＋ 新增代碼
      </button>
    </div>
  );
}

/** 多狀態點位的警報：各代碼分別設定等級，警報文字依觸發的代碼產生。 */
export function StateAlarmFields({
  point,
  states,
  place,
  onChange,
}: {
  point: Point;
  states: readonly CodeState[];
  place: PlaceInfo;
  onChange: (states: CodeState[]) => void;
}) {
  const texts = stateAlarmTexts(point, place);
  return (
    <>
      <div className="pair-states">
        {states.map((row) => (
          <label key={row.code} className="pair-state">
            <span>
              <code>{codeLabel(row.code, radixOf(point.decode))}</code>
              {row.text || '（未命名）'}
            </span>
            <select
              aria-label={`代碼 ${row.code} 警報等級`}
              value={row.level ?? ''}
              onChange={(event) =>
                onChange(
                  states.map((item) =>
                    item.code === row.code
                      ? {
                          ...item,
                          level:
                            (event.target.value as AlarmLevel) || undefined,
                        }
                      : item,
                  ),
                )
              }
            >
              <option value="">不警報</option>
              {levels.map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="hint">
        警報時顯示：
        {texts.length ? (
          <ul className="pair-alarm-texts">
            {texts.map((item) => (
              <li key={item.code}>
                <strong>{item.text}</strong>
              </li>
            ))}
          </ul>
        ) : (
          '（尚未設定警報等級）'
        )}
      </div>
    </>
  );
}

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
