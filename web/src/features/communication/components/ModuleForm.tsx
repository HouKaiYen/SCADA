import { useModuleDraft } from './use-module-draft';
import { useState } from 'react';
import type { CommunicationModule } from '../model/address';
import {
  moduleValues,
  validateModule,
  type ModuleErrors,
  type ModuleValues,
} from '../model/module-form';
import { ModuleFields } from './ModuleFields';
import { ModuleFormRow } from './ModuleFormRow';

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
  onSubmit: (values: ModuleValues, again: boolean) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { draft, setDraft, nameRef, advance } = useModuleDraft(
    module,
    modules,
    transport,
  );
  const [errors, setErrors] = useState<ModuleErrors>({});

  const [saving, setSaving] = useState(false);
  async function submit(again: boolean) {
    const next = validateModule(draft, modules, transport, module);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setSaving(true);
    try {
      if ((await onSubmit(moduleValues(draft), again)) && again) {
        advance();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <ModuleFormRow
      saving={saving}
      adding={!module}
      onSubmit={(again) => void submit(again)}
      onCancel={onCancel}
    >
      <ModuleFields
        nameRef={nameRef}
        draft={draft}
        errors={errors}
        transport={transport}
        onChange={(patch) => setDraft({ ...draft, ...patch })}
      />
    </ModuleFormRow>
  );
}
