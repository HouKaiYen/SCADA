import { useId, useState } from 'react';
import { DataTypeHelp } from './DataTypeHelp';
import {
  formatRef,
  formats,
  wordsOf,
  type IoAddress,
  type NumberDecode,
} from './io';
import { convertAllFormats, minus, parseRawValue } from './number-decode';
import './io.css';

/** 換算結果的顯示：整數原樣（超過安全整數範圍改科學記號），小數取 7 位有效數字。 */
function shown(value: number | undefined) {
  if (value === undefined) return '不可判定';
  if (Number.isSafeInteger(value)) return minus(String(value));
  if (Number.isInteger(value) || Math.abs(value) >= 1e15)
    return minus(value.toExponential(6));
  return minus(String(Number(value.toPrecision(7))));
}

const validRegister = (value: number | undefined): value is number =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 0xffff;

/**
 * 資料型別：輸入現場讀值，一次列出各型別換算結果，點選即設為點位的資料型別；
 * 字組順序與位元組交換另成一組並放在前面，變更後換算結果跟著更新。
 */
export function DataTypeFields({
  decode,
  address,
  rangeText,
  refs,
  onChange,
}: {
  decode: NumberDecode;
  /** 點位的起始位址，讀值欄位由此往後標示 */
  address: IoAddress;
  /** 使用暫存器的範圍文字，例如 40007–40008 */
  rangeText: string;
  /** 點位使用的暫存器位址，供計算教學標示 */
  refs: readonly string[];
  onChange: (values: Partial<NumberDecode>) => void;
}) {
  const name = useId();
  const [texts, setTexts] = useState(['0x4148', '0x0000', '0x0000', '0x0000']);
  const values = texts.map(parseRawValue);
  const valid = values.every(validRegister);
  // 讀值不合法時仍列出各型別（結果顯示 —），版面不跳動
  const results = valid
    ? convertAllFormats(values, decode)
    : formats.map((format) => ({ format, value: undefined }));
  const single = wordsOf(decode.format) === 1;

  return (
    <>
      <section className="decode-group" aria-label="字組與位元組順序">
        <h4>字組與位元組順序</h4>
        <label className="check-row">
          <input
            type="checkbox"
            checked={decode.lowWordFirst}
            disabled={single}
            onChange={(event) =>
              onChange({ lowWordFirst: event.target.checked })
            }
          />
          低字組在前（Word swap）{single && '（16 位元不適用）'}
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={decode.swapBytes}
            onChange={(event) => onChange({ swapBytes: event.target.checked })}
          />
          位元組交換（Byte swap）
        </label>
      </section>
      <section className="decode-group" aria-label="資料型別">
        <h4>資料型別</h4>
        <p className="hint">
          輸入現場讀到的暫存器值（十進位或 0x 開頭的 16
          進位），下表列出各型別換算結果，點選即設為此點位的資料型別。結果已套用上方的字組與位元組順序，未套用小數位與放大倍率。
        </p>
        <div className="decode-trial">
          {texts.map((text, index) => (
            <label key={index}>
              {formatRef(address.area, address.offset + index)}
              <input
                inputMode="text"
                value={text}
                aria-invalid={!validRegister(values[index]) || undefined}
                onChange={(event) =>
                  setTexts(
                    texts.map((item, i) =>
                      i === index ? event.target.value : item,
                    ),
                  )
                }
              />
            </label>
          ))}
        </div>
        {!valid && (
          <p className="field-error">
            每個暫存器須為 0–65535 的整數，或 0x0000–0xFFFF 的 16 進位
          </p>
        )}
        <div className="format-compare" role="radiogroup" aria-label="資料型別">
          {results.map((item) => (
            <label
              key={item.format}
              className="format-compare__row"
              data-selected={item.format === decode.format || undefined}
            >
              <input
                type="radio"
                name={name}
                value={item.format}
                checked={item.format === decode.format}
                onChange={() => onChange({ format: item.format })}
              />
              <code>{item.format}</code>
              <span className="format-compare__words">
                {wordsOf(item.format)} 個暫存器
              </span>
              <strong
                data-invalid={(valid && item.value === undefined) || undefined}
              >
                {valid ? shown(item.value) : '—'}
              </strong>
            </label>
          ))}
        </div>
        <p className="hint">
          目前：<code>{decode.format}</code>，使用暫存器 {rangeText}
        </p>
        <DataTypeHelp decode={decode} refs={refs} />
      </section>
    </>
  );
}
