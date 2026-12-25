import { useState } from 'react';
import type { CommunicationModule } from '../model/address';
import './address.css';

type Draft = {
  name: string;
  unitId: string;
  registerBlock: string;
  coilBlock: string;
};
const emptyDraft: Draft = {
  name: '',
  unitId: '',
  registerBlock: '',
  coilBlock: '',
};

/** 一次讀取的數量；設備不支援一次讀多個時可調小，1 為逐一讀取。 */
const blocks = [
  { key: 'registerBlock', label: '一次讀取暫存器數', max: 125, usual: 64 },
  { key: 'coilBlock', label: '一次讀取線圈數', max: 2000, usual: 512 },
] as const;

const unitRange = (transport: 'tcp' | 'rtu') =>
  transport === 'tcp' ? { min: 0, max: 255 } : { min: 1, max: 247 };

export type ModuleValues = Pick<
  CommunicationModule,
  'name' | 'unitId' | 'registerBlock' | 'coilBlock'
>;

/** 通訊模組表格中的一列表單；沒有 module 時為新增。 */
export function ModuleForm({
  module,
  modules,
  transport,
  onSubmit,
  onCancel,
}: {
  module?: CommunicationModule;
  /** 同一連線的模組，檢查 Unit ID 是否重複 */
  modules: readonly CommunicationModule[];
  transport: 'tcp' | 'rtu';
  onSubmit: (values: ModuleValues) => void;
  onCancel: () => void;
}) {
  const { min, max } = unitRange(transport);
  const [draft, setDraft] = useState<Draft>(() =>
    module
      ? {
          name: module.name,
          unitId: String(module.unitId),
          registerBlock: String(module.registerBlock ?? ''),
          coilBlock: String(module.coilBlock ?? ''),
        }
      : {
          ...emptyDraft,
          unitId: String(
            Math.max(min, ...modules.map((item) => item.unitId + 1)),
          ),
        },
  );
  const [errors, setErrors] = useState<Partial<Draft>>({});

  function submit() {
    const next: Partial<Draft> = {};
    const unitId = Number(draft.unitId);
    if (draft.name.trim() === '') next.name = '模組名稱不可空白';
    if (!/^\d+$/.test(draft.unitId) || unitId < min || unitId > max)
      next.unitId = `Unit ID 須為 ${min}–${max}`;
    else {
      const used = modules.find(
        (item) => item.unitId === unitId && item.id !== module?.id,
      );
      if (used) next.unitId = `Unit ID ${unitId} 已被「${used.name}」使用`;
    }
    for (const block of blocks) {
      const text = draft[block.key].trim();
      if (text && (!/^\d+$/.test(text) || +text < 1 || +text > block.max))
        next[block.key] = `${block.label}須為 1–${block.max}`;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    onSubmit({
      name: draft.name.trim(),
      unitId,
      registerBlock: Number(draft.registerBlock) || undefined,
      coilBlock: Number(draft.coilBlock) || undefined,
    });
  }

  return (
    <tr className="module-form">
      <td colSpan={5}>
        <form
          className="module-form-fields"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label>
            模組名稱
            <input
              value={draft.name}
              placeholder="例如 IO 模組 IO-B1B"
              aria-invalid={errors.name ? true : undefined}
              onChange={(event) =>
                setDraft({ ...draft, name: event.target.value })
              }
            />
            {errors.name && <span className="field-error">{errors.name}</span>}
          </label>
          <label>
            Unit ID（{min}–{max}）
            <input
              inputMode="numeric"
              value={draft.unitId}
              aria-invalid={errors.unitId ? true : undefined}
              onChange={(event) =>
                setDraft({ ...draft, unitId: event.target.value })
              }
            />
            {errors.unitId && (
              <span className="field-error">{errors.unitId}</span>
            )}
          </label>
          {blocks.map((block) => (
            <label key={block.key}>
              {block.label}（1–{block.max}）
              <input
                inputMode="numeric"
                value={draft[block.key]}
                placeholder={`預設 ${block.usual}`}
                aria-invalid={errors[block.key] ? true : undefined}
                onChange={(event) =>
                  setDraft({ ...draft, [block.key]: event.target.value })
                }
              />
              {errors[block.key] && (
                <span className="field-error">{errors[block.key]}</span>
              )}
            </label>
          ))}
          <button className="primary">{module ? '儲存' : '新增模組'}</button>
          <button type="button" onClick={onCancel}>
            取消
          </button>
        </form>
      </td>
    </tr>
  );
}
