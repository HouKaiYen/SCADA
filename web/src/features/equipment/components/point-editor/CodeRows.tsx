import { useId, useState } from 'react';
import type { IconKind } from '@/shared/floor-plan';
import {
  formatCode,
  parseCode,
  type CodeRadix,
} from '@/features/equipment/model/code-radix';
import {
  onOffCodes,
  type CodeState,
} from '@/features/equipment/model/equipment';
import { RemoveButton } from '@/shared/ui';
import { IconPicker } from '../IconPicker';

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
          <RemoveButton
            label={`移除代碼 ${formatCode(row.code, radix)}`}
            onClick={() => {
              setDrafts({});
              onChange(codes.filter((_, i) => i !== index));
            }}
          />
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
