import { useModuleDraft } from './use-module-draft';
import { useState } from 'react';
import { Dialog } from '@/shared/ui';
import type { CommunicationModule } from '../model/address';
import {
  moduleValues,
  validateModule,
  type ModuleErrors,
  type ModuleValues,
} from '../model/module-form';
import { ModuleFields } from './ModuleFields';
import { ModuleFormRow } from './ModuleFormRow';
import { CommunicationEditActions } from './CommunicationEditActions';
import {
  useCommunicationEdit,
  type ReportSaveError,
} from './use-communication-edit';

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
  onSubmit: (
    values: ModuleValues,
    again: boolean,
    reportError?: ReportSaveError,
  ) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { draft, setDraft, nameRef, advance } = useModuleDraft(
    module,
    modules,
    transport,
  );
  const [errors, setErrors] = useState<ModuleErrors>({});

  const [saving, setSaving] = useState(false);
  const edit = useCommunicationEdit();
  function valid() {
    const next = validateModule(draft, modules, transport, module);
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function submit(again: boolean) {
    if (!valid()) return;
    setSaving(true);
    try {
      if ((await onSubmit(moduleValues(draft), again)) && again) {
        advance();
      }
    } finally {
      setSaving(false);
    }
  }

  const fields = (
    <ModuleFields
      nameRef={nameRef}
      draft={draft}
      errors={errors}
      transport={transport}
      onChange={(patch) => setDraft({ ...draft, ...patch })}
    />
  );

  if (module) {
    const title = `編輯通訊模組「${module.name}」`;
    return (
      <Dialog
        title={title}
        closeOnBackdrop={false}
        preventClose={edit.saving}
        onClose={onCancel}
      >
        <form
          aria-label={title}
          className="module-edit-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (valid()) {
              void edit.save(event.currentTarget, (reportError) =>
                onSubmit(moduleValues(draft), false, reportError),
              );
            }
          }}
        >
          <div className="module-form-fields" inert={edit.saving}>
            {fields}
          </div>
          <CommunicationEditActions saving={edit.saving} error={edit.error} />
        </form>
      </Dialog>
    );
  }

  return (
    <ModuleFormRow
      saving={saving}
      adding
      onSubmit={(again) => void submit(again)}
      onCancel={onCancel}
    >
      {fields}
    </ModuleFormRow>
  );
}
