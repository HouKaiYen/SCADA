import { PageSave } from '@/shared/ui';
import { useState } from 'react';
import type { CommunicationModule } from '../model/address';
import {
  moduleBlocks,
  moduleDraft,
  moduleValues,
  unitRange,
  validateModule,
  type ModuleErrors,
  type ModuleValues,
} from '../model/module-form';
import './address.css';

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
  const [draft, setDraft] = useState(() =>
    moduleDraft(module, modules, transport),
  );
  const [errors, setErrors] = useState<ModuleErrors>({});

  function submit() {
    const next = validateModule(draft, modules, transport, module);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    onSubmit(moduleValues(draft));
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
          {moduleBlocks.map((block) => (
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
          <PageSave dirty beside />
          <button type="button" onClick={onCancel}>
            取消
          </button>
        </form>
      </td>
    </tr>
  );
}
