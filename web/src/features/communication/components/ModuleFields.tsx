import type { Ref } from 'react';
import {
  moduleBlocks,
  unitRange,
  type ModuleDraft,
  type ModuleErrors,
} from '../model/module-form';

/** 通訊模組的欄位：名稱、Unit ID 與一次讀取的數量。 */
export function ModuleFields({
  nameRef,
  draft,
  errors,
  transport,
  onChange,
}: {
  nameRef?: Ref<HTMLInputElement>;
  draft: ModuleDraft;
  errors: ModuleErrors;
  transport: 'tcp' | 'rtu';
  onChange: (patch: Partial<ModuleDraft>) => void;
}) {
  const { min, max } = unitRange(transport);
  return (
    <>
      <label>
        模組名稱
        <input
          ref={nameRef}
          value={draft.name}
          placeholder="例如 IO 模組 IO-B1B"
          aria-invalid={errors.name ? true : undefined}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        {errors.name && <span className="field-error">{errors.name}</span>}
      </label>
      <label>
        Unit ID（{min}–{max}）
        <input
          inputMode="numeric"
          value={draft.unitId}
          aria-invalid={errors.unitId ? true : undefined}
          onChange={(event) => onChange({ unitId: event.target.value })}
        />
        {errors.unitId && <span className="field-error">{errors.unitId}</span>}
      </label>
      {moduleBlocks.map((block) => (
        <label key={block.key}>
          {block.label}（1–{block.max}）
          <input
            inputMode="numeric"
            value={draft[block.key]}
            placeholder={`預設 ${block.usual}`}
            aria-invalid={errors[block.key] ? true : undefined}
            onChange={(event) => onChange({ [block.key]: event.target.value })}
          />
          {errors[block.key] && (
            <span className="field-error">{errors[block.key]}</span>
          )}
        </label>
      ))}
    </>
  );
}
