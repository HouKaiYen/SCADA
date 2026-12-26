import {
  ActionFields,
  NoticeFields,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { RemoveButton } from '@/shared/ui';
import type { RuleForm } from '../model/rule-graph';

/** 「執行」區塊：控制動作與警報／紀錄。 */
export function FormActions({
  catalog,
  form,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  form: RuleForm;
  onChange: (next: RuleForm) => void;
}) {
  return (
    <section>
      <h4 title="「成立時」在條件由不成立變成立時送出一次；「解除時」在條件不再成立時送出，可留「不動作」。">
        執行
      </h4>
      <div>
        <ul className="rule-actions">
          {form.actions.map((action, index) => (
            <li key={index} className="rule-condition">
              <ActionFields
                catalog={catalog}
                action={action}
                onChange={(next) =>
                  onChange({
                    ...form,
                    actions: form.actions.map((item, i) =>
                      i === index ? next : item,
                    ),
                  })
                }
              />
              <RemoveButton
                label={`移除動作 ${index + 1}`}
                onClick={() =>
                  onChange({
                    ...form,
                    actions: form.actions.filter((_, i) => i !== index),
                  })
                }
              />
            </li>
          ))}
        </ul>
        {(form.notices ?? []).length > 0 && (
          <ul className="rule-actions">
            {(form.notices ?? []).map((notice, index) => (
              <li key={index} className="rule-condition">
                <NoticeFields
                  value={notice}
                  onChange={(next) =>
                    onChange({
                      ...form,
                      notices: (form.notices ?? []).map((item, i) =>
                        i === index ? next : item,
                      ),
                    })
                  }
                />
                <RemoveButton
                  label={`移除警報／紀錄 ${index + 1}`}
                  onClick={() =>
                    onChange({
                      ...form,
                      notices: (form.notices ?? []).filter(
                        (_, i) => i !== index,
                      ),
                    })
                  }
                />
              </li>
            ))}
          </ul>
        )}
        <span className="rule-add-row">
          <button
            type="button"
            className="rule-add"
            onClick={() =>
              onChange({
                ...form,
                actions: [
                  ...form.actions,
                  { pointId: '', arming: false, onTrue: null, onFalse: null },
                ],
              })
            }
          >
            ＋控制
          </button>
          <button
            type="button"
            className="rule-add"
            onClick={() =>
              onChange({
                ...form,
                notices: [...(form.notices ?? []), { level: '一般', text: '' }],
              })
            }
          >
            ＋警報／紀錄
          </button>
        </span>
      </div>
    </section>
  );
}
