import { useId, useRef, useState } from 'react';
import {
  defaultNumber,
  type NumberDecoding,
} from '@/features/equipment/model/equipment';
import {
  wordsOf,
  type RegisterFormat,
  explainRegisters,
  minus,
  parseRawValue,
  sampleRegisters,
  type DecodeStep,
} from '@/features/communication';
import '../equipment.css';

/** 各資料型別的說明：佔用暫存器數、數值範圍與常見用途。 */
const rows: {
  format: RegisterFormat;
  words: number;
  range: string;
  usage: string;
}[] = [
  {
    format: 'uint16',
    words: 1,
    range: '0–65535',
    usage: '最常見。狀態、計數、多數設定值與不會是負數的量測',
  },
  {
    format: 'int16',
    words: 1,
    range: '−32768–32767',
    usage: '可能為負的值，例如溫度、功率、功率因數（文件寫 signed）',
  },
  {
    format: 'uint32',
    words: 2,
    range: '0–約 42.9 億',
    usage: '累積電度、累積水量等很大的整數（文件寫 2 Word、Long）',
  },
  {
    format: 'int32',
    words: 2,
    range: '約 ±21.4 億',
    usage: '可能為負的大數值，例如雙向電度',
  },
  {
    format: 'float32',
    words: 2,
    range: '含小數的實數',
    usage: '電表電壓、電流等（文件寫 Float、Real、IEEE 754）',
  },
  {
    format: 'uint64',
    words: 4,
    range: '極大的整數',
    usage: '少數電表的累積值',
  },
  { format: 'int64', words: 4, range: '極大的正負整數', usage: '少見' },
  { format: 'float64', words: 4, range: '高精度實數', usage: '少見（Double）' },
  {
    format: 'bcd16',
    words: 1,
    range: '0–9999',
    usage: '每 4 位元代表一位數字，例如 0x1234 讀成 1234；水表、舊型儀表',
  },
  {
    format: 'bcd32',
    words: 2,
    range: '0–99999999',
    usage: '8 位數的 BCD',
  },
];

function Steps({ steps, value }: { steps: DecodeStep[]; value?: number }) {
  return (
    <ol className="decode-steps">
      {steps.map((step, index) => (
        <li key={index}>
          <span>{step.label}</span>
          <code>{step.detail}</code>
        </li>
      ))}
      <li className="decode-steps__result">
        <span>結果</span>
        <strong>
          {value === undefined ? '不可判定' : minus(String(value))}
        </strong>
      </li>
    </ol>
  );
}

/** 現場讀值試算：依目前的資料型別、字組順序、位元組交換、小數位與倍率逐步計算。 */
function RegisterTrial({
  decode,
  refs,
}: {
  decode: NumberDecoding;
  refs: readonly string[];
}) {
  const count = wordsOf(decode.format);
  // 預設讀值依目前字組順序排列，讓預設結果與範例相同
  const [texts, setTexts] = useState(() => {
    const sample = sampleRegisters[decode.format].map(String);
    return decode.lowWordFirst ? sample.reverse() : sample;
  });
  const values = texts.slice(0, count).map(parseRawValue);
  const valid = values.every(
    (value) =>
      value !== undefined &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 0xffff,
  );
  const result = valid
    ? explainRegisters(values as number[], decode)
    : undefined;
  return (
    <>
      <div className="decode-trial">
        {Array.from({ length: count }, (_, index) => (
          <label key={index}>
            {refs[index] ?? `第 ${index + 1} 個暫存器`}
            <input
              inputMode="text"
              value={texts[index] ?? ''}
              aria-invalid={values[index] === undefined || undefined}
              onChange={(event) =>
                setTexts(
                  Array.from({ length: count }, (_, i) =>
                    i === index ? event.target.value : (texts[i] ?? '0'),
                  ),
                )
              }
            />
          </label>
        ))}
      </div>
      {result ? (
        <Steps steps={result.steps} value={result.value} />
      ) : (
        <p className="field-error">
          每個暫存器須為 0–65535 的整數，或 0x0000–0xFFFF 的 16 進位
        </p>
      )}
    </>
  );
}

/** 資料型別的說明與計算教學，點選後以彈出視窗顯示：目前型別的範例、現場讀值試算與各型別一覽。 */
export function DataTypeHelp({
  decode,
  refs,
}: {
  decode: NumberDecoding;
  /** 點位使用的暫存器位址，依序，例如 40001、40002 */
  refs: readonly string[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // 視窗開啟時才渲染內容，每次開啟試算都從預設讀值開始
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const current = decode.format;
  const sample = explainRegisters(sampleRegisters[current], {
    ...defaultNumber,
    format: current,
  });
  return (
    <div className="data-type-help">
      <button
        type="button"
        className="link-button"
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        ⓘ 資料型別怎麼選？看計算範例
      </button>
      <dialog
        ref={dialog}
        className="icon-dialog data-type-dialog"
        aria-labelledby={titleId}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // 點選背景（dialog 本身）時關閉
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="icon-dialog-body">
          <header className="icon-dialog-head">
            <h3 id={titleId}>資料型別說明（目前：{current}）</h3>
            <button type="button" onClick={() => dialog.current?.close()}>
              關閉
            </button>
          </header>
          {open && (
            <div className="data-type-help__panel">
              <p>
                設備回傳的是暫存器裡的原始數字（每個 16
                位元，0–65535）。資料型別決定這些數字怎麼組合、怎麼判讀成數值；32
                位元的型別連續佔用 2 個暫存器、64 位元佔用 4 個。
              </p>
              <h5>範例：{current} 讀值怎麼變成數值</h5>
              <Steps steps={sample.steps} value={sample.value} />
              <p className="hint">
                範例未套用字組順序、位元組交換與放大倍率；關閉視窗切換資料型別可看其他型別的範例。
              </p>
              <h5>用現場讀值試算</h5>
              <p className="hint">
                輸入通訊軟體（例如 Modbus Poll）讀到的暫存器值，可用十進位或 0x
                開頭的 16
                進位；會套用目前的字組順序、位元組交換、無效值、小數位與放大倍率。
              </p>
              <RegisterTrial
                key={`${current}-${decode.lowWordFirst}`}
                decode={decode}
                refs={refs}
              />
              <details>
                <summary>各型別一覽</summary>
                <ul className="data-type-help__list">
                  {rows.map((row) => (
                    <li
                      key={row.format}
                      aria-current={row.format === current || undefined}
                    >
                      <span className="data-type-help__head">
                        <code>{row.format}</code>
                        <span>
                          {row.words} 個暫存器｜{row.range}
                        </span>
                      </span>
                      <span>{row.usage}</span>
                    </li>
                  ))}
                </ul>
              </details>
              <p>
                <strong>怎麼判斷：</strong>
              </p>
              <ul>
                <li>
                  看廠商文件的 Format、Type、Data Type 欄位；只寫「1
                  Word」通常是 uint16，「2 Word」或「Long」是 32 位元。
                </li>
                <li>
                  有 signed、±、可能為負，選 int；有 Float、Real、小數，選
                  float32。
                </li>
                <li>
                  32 位元讀出的數字大得離譜（例如 65536
                  的倍數）時，勾「低字組在前」再試。
                </li>
                <li>
                  不確定時先選 uint16，到現場用讀值和儀表顯示比對；數值要乘以
                  0.1 這類情況在下方的小數位或放大倍率設定。
                </li>
              </ul>
            </div>
          )}
        </div>
      </dialog>
    </div>
  );
}
