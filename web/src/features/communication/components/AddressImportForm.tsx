import { useState } from 'react';

/** 貼上或選擇 CSV 點表匯入位址或 BACnet 物件。 */
export function AddressImportForm({
  bacnet,
  onSubmit,
}: {
  bacnet: boolean;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState('');
  return (
    <div className="method-import">
      <label>
        貼上點表（可直接從 Excel 複製）或選擇 CSV 檔
        <textarea
          rows={6}
          value={text}
          placeholder={
            bacnet
              ? '物件,備註\nBI-1,運轉狀態\nAI-1,出水溫度\nAV-1,溫度設定'
              : '位址,備註\n00001,DI 1\n00017,DO 1\n40001,電流 L'
          }
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="method-import-actions">
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          aria-label="選擇 CSV 檔"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (file) setText(await file.text());
          }}
        />
        <button
          type="button"
          className="primary"
          disabled={text.trim() === ''}
          onClick={() => onSubmit(text)}
        >
          匯入
        </button>
      </div>
      <p className="hint">
        {bacnet
          ? '欄位：物件（AI-1、AI:1、analog-input 1 皆可）、備註（選填）。'
          : '欄位：位址（00001／10001／30001／40001 格式）、備註（選填）。'}
        第一列若為標題會自動略過。
      </p>
    </div>
  );
}
