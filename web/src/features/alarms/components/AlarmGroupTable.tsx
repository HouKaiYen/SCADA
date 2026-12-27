import { Fragment, useId, useState } from 'react';
import { type AlarmLevel, IconPicker } from '@/features/equipment';
import type { SitePage } from '@/features/site';
import { confirmAction, RemoveButton } from '@/shared/ui';
import { nameOrUnnamed } from '@/shared/lib';
import { groupIcon, groupRows, type AlarmGroup } from '../model/alarm-groups';
import { alarmLevels, type AlarmRow } from '../model/alarm-rows';

/** 離開欄位時才儲存的文字欄位，避免輸入途中存入不完整的名稱。 */
function TextField({
  value,
  required,
  onCommit,
  ...props
}: {
  value: string;
  required?: boolean;
  onCommit: (value: string) => void;
  'aria-label': string;
  list?: string;
}) {
  return (
    <input
      {...props}
      key={value}
      defaultValue={value}
      onBlur={(event) => {
        const next = event.currentTarget.value.trim();
        if (required && !next) event.currentTarget.value = value;
        else if (next !== value) onCommit(next);
      }}
    />
  );
}

/** 警報群組：任一成員觸發時只出現一則，可放到消防的總點頁。 */
export function AlarmGroupTable({
  groups,
  rows,
  pages,
  onChange,
  onTry,
}: {
  groups: readonly AlarmGroup[];
  rows: readonly AlarmRow[];
  /** 清單由下到上 */
  pages: readonly SitePage[];
  onChange: (groups: readonly AlarmGroup[]) => void;
  onTry: (group: AlarmGroup, members: readonly AlarmRow[]) => void;
}) {
  const categoriesId = useId();
  const [open, setOpen] = useState<string>();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const selected = groups.filter(({ id }) => picked.has(id));
  const allPicked = groups.length > 0 && selected.length === groups.length;
  const categories = [
    ...new Set(['火警', '故障', ...groups.map(({ category }) => category)]),
  ].filter(Boolean);
  const patch = (id: string, change: Partial<AlarmGroup>) =>
    onChange(
      groups.map((group) =>
        group.id === id ? { ...group, ...change } : group,
      ),
    );

  return (
    <section className="panel alarm-section" aria-labelledby="alarm-groups">
      <h2 id="alarm-groups">警報群組（{groups.length}）</h2>
      <p className="hint">
        多個點位合成一則警報，例如把 3F 的偵測器合成「3F
        火警」：任一點觸發就發生，全部恢復才恢復。在下方總表勾選點位建立。
      </p>
      {groups.length === 0 ? (
        <p>目前沒有群組，每個點位各自警報。</p>
      ) : (
        <>
          <div className="alarm-bulk">
            <span>已選 {selected.length} 組</span>
            <button
              type="button"
              disabled={!selected.length}
              onClick={async () => {
                if (
                  !(await confirmAction({
                    action: '解散群組',
                    message: `要解散 ${selected.length} 個群組嗎？點位會恢復各自警報。`,
                    danger: true,
                  }))
                )
                  return;
                onChange(groups.filter(({ id }) => !picked.has(id)));
                setPicked(new Set());
              }}
            >
              解散群組
            </button>
          </div>
          <div className="alarm-scroll">
            <datalist id={categoriesId}>
              {categories.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
            <table className="alarm-table">
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="選取所有群組"
                      checked={allPicked}
                      onChange={() =>
                        setPicked(
                          new Set(allPicked ? [] : groups.map(({ id }) => id)),
                        )
                      }
                    />
                  </th>
                  <th scope="col">群組名稱</th>
                  <th scope="col">圖示</th>
                  <th scope="col">頁面</th>
                  <th scope="col">分類</th>
                  <th scope="col">等級</th>
                  <th scope="col">點位</th>
                  <th scope="col">
                    <span className="visually-hidden">試播</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const members = groupRows(group, rows);
                  const missing = group.members.length - members.length;
                  const expanded = open === group.id;
                  return (
                    <Fragment key={group.id}>
                      <tr>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`選取群組 ${group.name}`}
                            checked={picked.has(group.id)}
                            onChange={() => {
                              const next = new Set(picked);
                              if (!next.delete(group.id)) next.add(group.id);
                              setPicked(next);
                            }}
                          />
                        </td>
                        <td>
                          <TextField
                            aria-label={`${group.name} 名稱`}
                            required
                            value={group.name}
                            onCommit={(name) => patch(group.id, { name })}
                          />
                        </td>
                        <td>
                          <IconPicker
                            label={`${group.name} 圖示`}
                            value={group.icon}
                            fallback={groupIcon({ ...group, icon: undefined })}
                            onChange={(icon) => patch(group.id, { icon })}
                          />
                        </td>
                        <td>
                          <select
                            aria-label={`${group.name} 頁面`}
                            value={group.pageId ?? ''}
                            onChange={(event) =>
                              patch(group.id, {
                                pageId: event.currentTarget.value || undefined,
                              })
                            }
                          >
                            <option value="">不指定</option>
                            {[...pages].reverse().map(({ id, name }) => (
                              <option key={id} value={id}>
                                {name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <TextField
                            aria-label={`${group.name} 分類`}
                            list={categoriesId}
                            value={group.category ?? ''}
                            onCommit={(category) =>
                              patch(group.id, {
                                category: category || undefined,
                              })
                            }
                          />
                        </td>
                        <td>
                          <select
                            aria-label={`${group.name} 等級`}
                            value={group.level}
                            onChange={(event) =>
                              patch(group.id, {
                                level: event.currentTarget.value as AlarmLevel,
                              })
                            }
                          >
                            {alarmLevels.map((level) => (
                              <option key={level}>{level}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() =>
                              setOpen(expanded ? undefined : group.id)
                            }
                          >
                            {members.length} 點 {expanded ? '▴' : '▾'}
                          </button>
                          {(missing > 0 || !members.length) && (
                            <small className="field-error">
                              {members.length
                                ? ` ${missing} 點已失效`
                                : ' 沒有可用的點位，不會警報'}
                            </small>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            disabled={!members.length}
                            onClick={() => onTry(group, members)}
                          >
                            試播
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr>
                          <td colSpan={8}>
                            <ul className="alarm-group__members">
                              {members.map((row) => {
                                const { key, equipment, point } = row;
                                const name = `${equipment.name}／${nameOrUnnamed(point.pointName)}：${row.condition}`;
                                return (
                                  <li key={key}>
                                    {name}
                                    <RemoveButton
                                      label={`將 ${name} 移出 ${group.name}`}
                                      onClick={() =>
                                        patch(group.id, {
                                          members: group.members.filter(
                                            (item) => item !== key,
                                          ),
                                        })
                                      }
                                    />
                                  </li>
                                );
                              })}
                            </ul>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
