import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { DataTypeHelp } from './DataTypeHelp';
import {
  formatRef,
  formats,
  wordsOf,
  type Address,
  convertAllFormats,
  convertedText as shown,
  parseRawValue,
  segmentReadingsQuery,
} from '@/features/communication';
import {
  liveState,
  registerFields,
  restoreLive,
  type ManualRegisters,
} from '@/features/equipment/model/live-registers';
import { type NumberDecoding } from '@/features/equipment/model/point-draft';
import '../equipment.css';

const validRegister = (value: number | undefined): value is number =>
  value !== undefined &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 0xffff;

/**
 * 資料型別：帶入即時讀值或輸入現場讀值，一次列出各型別換算結果，點選即設為點位的資料型別；
 * 字組順序與位元組交換另成一組並放在前面，變更後換算結果跟著更新。
 */
export function DataTypeFields({
  decode,
  address,
  rangeText,
  refs,
  onChange,
}: {
  decode: NumberDecoding;
  /** 點位的起始位址，讀值欄位由此往後標示 */
  address: Address;
  /** 使用暫存器的範圍文字，例如 40007–40008 */
  rangeText: string;
  /** 點位使用的暫存器位址，供計算教學標示 */
  refs: readonly string[];
  onChange: (values: Partial<NumberDecoding>) => void;
}) {
  const name = useId();
  // 只記手動修改過的欄位；其餘欄位跟著即時讀值
  const [manual, setManual] = useState<ManualRegisters>({});
  const live = useQuery(
    segmentReadingsQuery(
      address.moduleId,
      address.area,
      address.offset,
      Math.min(4, 65536 - address.offset),
    ),
  );
  const fields = registerFields(
    address.area,
    address.offset,
    live.data,
    manual,
  );
  const state = live.data && liveState(live.data);
  const values = fields.map((field) => parseRawValue(field.text));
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
          欄位帶入即時讀值，也可自行輸入暫存器值（十進位或 0x 開頭的 16
          進位），下表列出各型別佔用的暫存器數與換算結果，點選即設為此點位的資料型別。結果已套用上方的字組與位元組順序，未套用小數位與放大倍率。
        </p>
        <div className="live-readings">
          <span role="status">
            {live.isFetching
              ? '讀取即時讀值中…'
              : live.error
                ? `無法讀取即時讀值：${live.error.message}`
                : state &&
                  ('readAt' in state
                    ? `即時讀值（讀取時間 ${new Date(state.readAt).toLocaleTimeString('zh-TW', { hour12: false })}）`
                    : `無即時讀值（${state.unavailable}）`)}
          </span>
          <button
            type="button"
            className="link-button"
            disabled={live.isFetching}
            onClick={() => void live.refetch()}
          >
            重新讀取
          </button>
          {state && 'readAt' in state && (
            <button
              type="button"
              className="link-button"
              onClick={() => setManual(restoreLive(manual, fields))}
            >
              帶入即時讀值
            </button>
          )}
        </div>
        <div className="decode-trial">
          {fields.map((field, index) => (
            <div key={index}>
              <label>
                {formatRef(address.area, address.offset + index)}
                <input
                  inputMode="text"
                  value={field.text}
                  aria-invalid={!validRegister(values[index]) || undefined}
                  aria-describedby={
                    field.reason ? `${name}-reason-${index}` : undefined
                  }
                  onChange={(event) =>
                    setManual({ ...manual, [index]: event.target.value })
                  }
                />
              </label>
              {field.reason && (
                <small id={`${name}-reason-${index}`}>{field.reason}</small>
              )}
            </div>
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
                {wordsOf(item.format)} 個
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
