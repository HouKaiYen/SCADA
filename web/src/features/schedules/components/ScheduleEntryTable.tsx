import {
  ValueInput,
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { RemoveButton } from '@/shared/ui';
import { TimeField } from '@/shared/date-fields';
import type { ScheduleDefinition, validate } from '../model/schedule';
import { removeTarget, setEntry, setValue } from '../model/schedule-edit';
import { targetLabel } from '../model/schedule-text';

/** 時間表：每列一個時間，每欄一個控制對象。 */
export function ScheduleEntryTable({
  catalog,
  draft,
  problems,
  full,
  editable,
  onChange,
}: {
  catalog: ControlTargetCatalog;
  draft: ScheduleDefinition;
  problems: ReturnType<typeof validate>;
  /** 可改控制對象與動作 */
  full: boolean;
  editable: boolean;
  onChange: (next: ScheduleDefinition) => void;
}) {
  return (
    <table className="schedule-editor__table">
      <thead>
        <tr>
          <th scope="col">時間</th>
          {draft.targets.map((target, index) => (
            <th scope="col" key={`${target.pointId}-${target.arming}`}>
              <span>{targetLabel(catalog, target)}</span>
              {full && (
                <RemoveButton
                  label={`移除控制對象 ${targetLabel(catalog, target)}`}
                  onClick={() => onChange(removeTarget(draft, index))}
                />
              )}
            </th>
          ))}
          {full && <th aria-label="移除" />}
        </tr>
      </thead>
      <tbody>
        {draft.entries.map((entry, index) => {
          const problem = problems.find((item) => item.entry === index);
          return (
            <tr key={index} data-problem={problem ? true : undefined}>
              <td>
                <TimeField
                  aria-label={`第 ${index + 1} 列時間`}
                  value={entry.time}
                  readOnly={!editable}
                  onChange={(value) =>
                    onChange(
                      setEntry(draft, index, {
                        ...entry,
                        time: value,
                      }),
                    )
                  }
                />
                <label
                  className="schedule-editor__next-day"
                  title="在所勾星期的下一天執行，例如 18:00 開燈、隔天 05:00 關燈"
                >
                  <input
                    type="checkbox"
                    checked={entry.nextDay ?? false}
                    disabled={!editable}
                    onChange={(event) =>
                      onChange(
                        setEntry(draft, index, {
                          ...entry,
                          nextDay: event.target.checked || undefined,
                        }),
                      )
                    }
                  />
                  隔天
                </label>
                {problem && (
                  <small className="schedule-editor__problem">
                    {problem.text}
                  </small>
                )}
              </td>
              {draft.targets.map((target, column) => {
                const value = entry.values[column] ?? null;
                return (
                  <td key={column}>
                    {full ? (
                      <ValueInput
                        catalog={catalog}
                        pointId={target.pointId}
                        arming={target.arming}
                        allowNone
                        label={`${entry.time} ${targetLabel(catalog, target)}`}
                        value={value}
                        onChange={(next) =>
                          onChange(
                            setValue(catalog, draft, index, column, next),
                          )
                        }
                      />
                    ) : (
                      <span className="schedule-editor__value">
                        {valueText(
                          catalog,
                          target.pointId,
                          value,
                          target.arming,
                        )}
                      </span>
                    )}
                  </td>
                );
              })}
              {full && (
                <td>
                  <RemoveButton
                    label={`移除 ${entry.time} 這一列`}
                    onClick={() => onChange(setEntry(draft, index, undefined))}
                  />
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
