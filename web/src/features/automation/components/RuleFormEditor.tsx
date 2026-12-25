import { useState } from 'react';
import {
  SecondsInput,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import type { RuleForm } from '../model/rule-graph';
import { FormActions } from './FormActions';
import { GroupEditor } from './GroupEditor';

/** 表單檢視：當／持續／執行／解除時。內容變更即轉為規則圖。 */
export function RuleFormEditor({
  catalog,
  initial,
  readOnly,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  initial: RuleForm;
  readOnly: boolean;
  onChange: (form: RuleForm) => void;
}) {
  const [form, setForm] = useState(initial);
  const update = (next: RuleForm) => {
    setForm(next);
    onChange(next);
  };
  return (
    <fieldset className="rule-form" disabled={readOnly}>
      <section>
        <h4>當</h4>
        <GroupEditor
          catalog={catalog}
          group={form.when}
          depth={0}
          onChange={(when) => update({ ...form, when })}
        />
      </section>
      <section className="rule-form__timing">
        <h4>時間</h4>
        <SecondsInput
          label="連續成立"
          value={form.sustain}
          onChange={(sustain) => update({ ...form, sustain })}
        />
        <SecondsInput
          label="解除後再維持"
          value={form.offDelay}
          onChange={(offDelay) => update({ ...form, offDelay })}
        />
      </section>
      <FormActions catalog={catalog} form={form} onChange={update} />
    </fieldset>
  );
}
