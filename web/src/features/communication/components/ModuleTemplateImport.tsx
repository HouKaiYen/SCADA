import { useState } from 'react';
import { useModuleTemplateLibrary } from '../api/module-template-library';
import { isBacnet, type AddressSource } from '../model/address';
import type { CommunicationData } from '../model/communication-data';
import {
  applyModuleTemplate,
  parseModuleTemplate,
} from '../model/module-template-file';

export function ModuleTemplateImport({
  module,
  data,
  onChange,
}: {
  module: AddressSource;
  data: CommunicationData;
  onChange: (
    next: CommunicationData,
    message: string,
  ) => Promise<boolean> | void;
}) {
  const { items, query } = useModuleTemplateLibrary();
  const compatible = items.filter(
    ({ protocol }) => protocol === (isBacnet(module) ? 'bacnet' : 'modbus'),
  );
  const [selected, setSelected] = useState('');
  const [template, setTemplate] =
    useState<ReturnType<typeof parseModuleTemplate>>();
  const [problem, setProblem] = useState('');
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);

  async function read(file: File) {
    setReading(true);
    setSelected('');
    setTemplate(undefined);
    setProblem('');
    try {
      setTemplate(parseModuleTemplate(await file.text(), module));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : '無法讀取設定檔');
    } finally {
      setReading(false);
    }
  }

  async function apply() {
    if (!template || saving) return;
    const { next, added, skipped } = applyModuleTemplate(
      template,
      module,
      data,
      () => crypto.randomUUID(),
    );
    setSaving(true);
    setProblem('');
    try {
      const saved = await onChange(
        next,
        `已套用「${template.name}」，新增 ${added} 筆，保留 ${skipped} 筆既有資料。`,
      );
      if (saved === false) setProblem('套用失敗，請查看錯誤訊息後重試。');
      else {
        setTemplate(undefined);
        setSelected('');
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : '套用設定檔失敗');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="method-import">
      <label>
        系統設定檔
        <select
          value={selected}
          disabled={saving || reading || query.isPending}
          onChange={(event) => {
            const id = event.target.value;
            setSelected(id);
            setTemplate(compatible.find((item) => item.id === id));
            setProblem('');
          }}
        >
          <option value="">
            {query.isPending ? '載入中…' : '選擇通訊模組設定檔'}
          </option>
          {compatible.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      {query.isError && (
        <p className="field-error">無法讀取系統設定檔，可從電腦選擇檔案。</p>
      )}
      <label>
        通訊模組設定檔
        <input
          type="file"
          accept=".json,application/json"
          disabled={reading || saving}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void read(file);
          }}
        />
      </label>
      {template && (
        <div className="method-import-actions">
          <p className="hint">
            套用「{template.name}」的讀取設定與 {template.addresses.length}{' '}
            筆通訊資料。
            {template.protocol === 'modbus'
              ? `每次讀取暫存器 ${template.registerBlock}、線圈 ${template.coilBlock}。`
              : `每輪間隔 ${template.roundPauseMs} 毫秒。`}
            已有的位址與備註會保留。
          </p>
          <button
            type="button"
            className="primary"
            disabled={saving}
            onClick={() => void apply()}
          >
            {saving ? '套用中…' : '套用設定檔'}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="field-error">
          {problem}
        </p>
      )}
    </div>
  );
}
