import { useState } from 'react';
import { confirmAction } from '@/shared/ui';
import {
  templateProblems,
  type DeviceTemplate,
} from '../model/device-template';
import {
  parseTemplateFile,
  templateFileName,
  toTemplateFile,
} from '../model/device-template-file';
import { sampleTemplates } from '../model/device-file-samples';
import { TemplateEditor } from './TemplateEditor';
import '@/features/communication';
import './device-templates.css';

type Document = {
  readonly template: DeviceTemplate;
  /** 開啟的檔名；新檔或範例為 undefined */
  readonly fileName?: string;
  readonly dirty: boolean;
  /** 換文件時遞增，讓編輯欄位重新載入 */
  readonly version: number;
};

const blank = (): DeviceTemplate => ({
  id: 'file',
  name: '',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 1,
  loopStride: 100,
  registerBlock: 64,
  coilBlock: 512,
  points: [],
});

/** 下載設定檔：一個型號一個 JSON 檔，在任何案場的 ② 匯入設備使用。 */
function download(template: DeviceTemplate) {
  const url = URL.createObjectURL(
    new Blob([toTemplateFile(template)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = templateFileName(template);
  link.click();
  URL.revokeObjectURL(url);
}

/** 設備設定檔編輯器：與案場資料無關，開啟、編輯並存成設定檔。 */
export function DeviceFileEditor() {
  const [doc, setDoc] = useState<Document>();
  const [openProblems, setOpenProblems] = useState<string>();
  const problems = doc ? templateProblems(doc.template) : [];

  async function replace(template: DeviceTemplate, fileName?: string) {
    if (
      doc?.dirty &&
      !(await confirmAction({
        action: '放棄變更',
        message: '目前的設定檔尚未存檔，確定要放棄變更？',
        danger: true,
      }))
    )
      return false;
    setDoc({
      template,
      fileName,
      dirty: false,
      version: (doc?.version ?? 0) + 1,
    });
    setOpenProblems(undefined);
    return true;
  }

  async function open(file: File) {
    const parsed = parseTemplateFile(await file.text(), () => 'file');
    if (!parsed.ok) {
      setOpenProblems(`${file.name}：${parsed.problems.join('；')}`);
      return;
    }
    replace(parsed.template, file.name);
  }

  return (
    <div className="device-files">
      <div className="communication-toolbar">
        <p className="hint">
          一個設備型號一個設定檔：點位表、迴路與讀取區塊。設定檔不含 IP 與 Unit
          ID，可帶到任何案場，在「② 通訊連線 → 匯入設備」使用。
        </p>
        <div className="row-actions">
          <button type="button" onClick={() => replace(blank())}>
            開新檔
          </button>
          <label className="file-button">
            開啟檔案…
            <input
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void open(file);
              }}
            />
          </label>
          <select
            aria-label="載入範例"
            value=""
            onChange={(event) => {
              const sample = sampleTemplates.find(
                (item) => item.id === event.target.value,
              );
              if (sample) replace(structuredClone(sample));
            }}
          >
            <option value="">載入範例…</option>
            {sampleTemplates.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="primary"
            disabled={!doc || problems.length > 0}
            title={problems.length > 0 ? '請先修正下方列出的問題' : undefined}
            onClick={() => {
              if (!doc) return;
              download(doc.template);
              setDoc({ ...doc, dirty: false });
            }}
          >
            存成檔案
          </button>
        </div>
      </div>

      {openProblems && <p className="field-error">{openProblems}</p>}

      {doc ? (
        <section className="panel">
          <h3>
            {doc.fileName ?? templateFileName(doc.template)}
            {doc.dirty && <small className="hint">（未存檔）</small>}
          </h3>
          <TemplateEditor
            key={doc.version}
            value={doc.template}
            onChange={(template) => setDoc({ ...doc, template, dirty: true })}
          />
        </section>
      ) : (
        <section className="panel">
          <p>
            按「開新檔」從空白開始，「開啟檔案」修改既有設定檔，或從「載入範例」挑一個改。
          </p>
        </section>
      )}
    </div>
  );
}
