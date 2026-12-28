import { useState } from 'react';
import type { CommunicationModule } from '../model/address';
import {
  moduleDraft,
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
  onSubmit: (values: ModuleValues) => void;
  onCancel: () => void;
}) {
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
    <ModuleFormRow onSubmit={submit} onCancel={onCancel}>
      <ModuleFields
        draft={draft}
        errors={errors}
        transport={transport}
        onChange={(patch) => setDraft({ ...draft, ...patch })}
      />
    </ModuleFormRow>
  );
}
