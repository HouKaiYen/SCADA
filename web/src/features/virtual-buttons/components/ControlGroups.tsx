import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  deleteGroup,
  groupsQuery,
  saveGroup,
  virtualFailure,
} from '../api/virtual-button-api';
import {
  groupCandidates,
  groupMembers,
  memberKindLabel,
  type ControlGroup,
  type GroupCandidate,
  type GroupMemberSetting,
} from '../model/virtual-button';

/** 不與現有群組同名的預設名稱。 */
function freeName(groups: readonly ControlGroup[]) {
  let number = groups.length + 1;
  while (groups.some(({ name }) => name === `新群組 ${number}`)) number++;
  return `新群組 ${number}`;
}

/** 每台設備要寫入的值，選法與設備卡片一致：按鈕給選單、滑桿給滑桿、其他數值填數字。 */
function MemberValue({
  member,
  value: stored,
  disabled,
  onChange,
}: {
  member: GroupCandidate;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  // 拖動或輸入中的值，放開或離開欄位才儲存
  const [value, setValue] = useState(stored);
  const commit = () => {
    if (value !== stored) onChange(value);
  };
  const { point, equipment, options, range } = member;
  const label = `${equipment.name} ${point.pointName} 的值`;
  // 設備卡片是按鈕（開關、檔位、狀態）：給選單
  if (options)
    return (
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.text}
          </option>
        ))}
      </select>
    );
  // 設備卡片是滑桿（無段調光、無段色溫）：給滑桿
  if (range)
    return (
      <span className="control-groups__value control-groups__value--slider">
        <input
          type="range"
          aria-label={label}
          min={range.min}
          max={range.max}
          step={range.step}
          value={value}
          disabled={disabled}
          onChange={(event) => setValue(Number(event.target.value))}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <output>
          {value}
          {range.unit}
        </output>
      </span>
    );
  // 其他數值（例如空調設定溫度）：填數字
  return (
    <span className="control-groups__value">
      <input
        type="number"
        aria-label={label}
        value={value}
        disabled={disabled}
        step="any"
        onChange={(event) => setValue(Number(event.target.value))}
        onBlur={commit}
      />
      {point.unit && <span>{point.unit}</span>}
    </span>
  );
}

/** 名稱；離開欄位才儲存，空白或同名時留在畫面上並說明。 */
function GroupName({
  name: stored,
  taken,
  disabled,
  onChange,
}: {
  name: string;
  taken: (name: string) => boolean;
  disabled: boolean;
  onChange: (name: string) => void;
}) {
  const [name, setName] = useState(stored);
  const text = name.trim();
  const duplicate = taken(text);
  return (
    <label className="control-groups__name">
      名稱
      <input
        value={name}
        maxLength={30}
        disabled={disabled}
        aria-invalid={duplicate || !text}
        onChange={(event) => setName(event.target.value)}
        onBlur={() => {
          if (text && !duplicate && text !== stored) onChange(text);
        }}
      />
      {duplicate && (
        <span role="alert" className="field-error">
          已有同名群組
        </span>
      )}
    </label>
  );
}

/**
 * 讀取與儲存群組，修改立即生效。連續修改依序送出，每次接在自己上一次的修訂號之後；
 * 他人已修改時停下並重新讀取。
 */
function useGroups() {
  const client = useQueryClient();
  const list = useQuery(groupsQuery);
  // 還沒存完的內容先顯示在畫面上
  const [drafts, setDrafts] = useState<readonly ControlGroup[]>([]);
  const saved = useRef(new Map<string, number>());
  const write = useMutation({
    scope: { id: groupsQuery.queryKey[0] },
    mutationFn: async ({ group, remove }: GroupWrite) => {
      let revision = group.revision;
      for (
        let next = saved.current.get(`${group.id}:${revision}`);
        next !== undefined;
        next = saved.current.get(`${group.id}:${revision}`)
      )
        revision = next;
      if (remove) return deleteGroup(group.id, revision);
      const stored = await saveGroup({ ...group, revision });
      saved.current.set(`${group.id}:${revision}`, stored.revision);
      return stored;
    },
    onSettled: async (_result, _error, { group }) => {
      await client.invalidateQueries({ queryKey: groupsQuery.queryKey });
      setDrafts((items) => items.filter((item) => item !== group));
    },
  });
  const stored = list.data ?? [];
  const groups = [
    ...stored.map((item) => drafts.find(({ id }) => id === item.id) ?? item),
    ...drafts.filter(({ id }) => !stored.some((item) => item.id === id)),
  ];
  return {
    list,
    groups,
    write,
    change(group: ControlGroup) {
      setDrafts((items) => [
        ...items.filter(({ id }) => id !== group.id),
        group,
      ]);
      write.mutate({ group });
    },
  };
}

type GroupWrite = { readonly group: ControlGroup; readonly remove?: true };

/**
 * 控制群組：挑選設備點位並為每一台設定要寫入的值，
 * 連動、排程或虛擬按鍵「套用」時，每台照自己的值寫入。
 */
export function ControlGroups({ editing }: { editing: boolean }) {
  const site = siteInfo();
  const [data] = useState(loadEquipmentData);
  const { list, groups, write, change } = useGroups();
  const [chosenId, setSelectedId] = useState<string>();
  const [subsystem, setSubsystem] = useState('');
  const [page, setPage] = useState('');
  const [query, setQuery] = useState('');
  const group = groups.find(({ id }) => id === chosenId) ?? groups[0];

  function add() {
    const next: ControlGroup = {
      id: crypto.randomUUID(),
      revision: 0,
      name: freeName(groups),
      members: [],
    };
    change(next);
    setSelectedId(next.id);
  }

  const members = group ? groupMembers(data, group) : [];
  const invalid = members.filter(({ setting }) => !setting.valid).length;
  const chosen = new Set(group?.members.map(({ pointId }) => pointId));
  const candidates = group
    ? groupCandidates(data).filter(
        ({ equipment, point }) =>
          (!subsystem || equipment.subsystemId === subsystem) &&
          (!page || equipment.pageId === page) &&
          `${equipment.name} ${point.pointName}`.includes(query.trim()),
      )
    : [];
  const addMembers = (items: readonly GroupCandidate[]) =>
    group &&
    change({
      ...group,
      members: [
        ...group.members,
        ...items
          .filter(({ point }) => !chosen.has(point.id))
          .map(({ equipment, point, initial }, index) => ({
            pointId: point.id,
            value: initial,
            position: group.members.length + index,
            equipmentName: equipment.name,
            pointName: point.pointName,
            valid: true,
          })),
      ],
    });
  const removeMember = (setting: GroupMemberSetting) =>
    group &&
    change({
      ...group,
      members: group.members.filter((item) => item !== setting),
    });
  const setValue = (setting: GroupMemberSetting, value: number) =>
    group &&
    change({
      ...group,
      members: group.members.map((item) =>
        item === setting ? { ...item, value } : item,
      ),
    });
  const pages = subsystem
    ? site.homePagesOf(subsystem as Parameters<typeof site.homePagesOf>[0])
    : site.homePages;
  const place = ({ equipment }: GroupCandidate) =>
    [site.subsystemName(equipment.subsystemId), site.pageName(equipment.pageId)]
      .filter(Boolean)
      .join(' · ');

  if (!list.data)
    return list.isError ? (
      <LoadError
        what="控制群組"
        error={list.error}
        onRetry={() => void list.refetch()}
      />
    ) : (
      <LoadingBlock what="控制群組" minHeight={200} />
    );

  return (
    <div className="control-groups">
      <section className="panel control-groups__list">
        <div className="control-groups__head">
          <h2>控制群組</h2>
          {editing && (
            <button type="button" className="primary" onClick={add}>
              ＋ 新增群組
            </button>
          )}
        </div>
        <p className="hint">
          挑選設備並為每一台設定要寫入的值（例如 A 燈開 80%、B 燈關、空調
          26°C）。連動、排程或虛擬按鍵選「群組－名稱」＝套用，就會照各自的值寫入。
        </p>
        {groups.length === 0 ? (
          <p>尚無群組。</p>
        ) : (
          <ul>
            {groups.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === group?.id}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span>{item.name || '（未命名）'}</span>
                  <small>{item.members.length} 個點位</small>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {group && (
        <section
          className="panel control-groups__detail"
          aria-label={`群組 ${group.name}`}
        >
          <GroupName
            key={`${group.id}:${group.name}`}
            name={group.name}
            disabled={!editing}
            taken={(name) =>
              groups.some((item) => item.id !== group.id && item.name === name)
            }
            onChange={(name) => change({ ...group, name })}
          />
          {write.isError && (
            <p role="alert" className="field-error">
              {virtualFailure(write.error)}
            </p>
          )}

          <h3>成員與套用時的值（{members.length}）</h3>
          {members.length === 0 ? (
            <p className="hint">還沒有成員，請從下方挑選。</p>
          ) : (
            <table className="control-groups__table">
              <thead>
                <tr>
                  <th scope="col">設備</th>
                  <th scope="col">點位</th>
                  <th scope="col">種類</th>
                  <th scope="col">套用時的值</th>
                  <th scope="col">子系統 · 頁面</th>
                  {editing && <th scope="col" />}
                </tr>
              </thead>
              <tbody>
                {members.map(({ setting, candidate }) => {
                  const { equipmentName, pointName, value } = setting;
                  return (
                    <tr
                      key={setting.pointId ?? `#${setting.position}`}
                      data-invalid={!setting.valid || undefined}
                    >
                      <td>{candidate?.equipment.name ?? equipmentName}</td>
                      <td>{candidate?.point.pointName ?? pointName}</td>
                      <td>
                        {candidate ? memberKindLabel[candidate.kind] : '—'}
                      </td>
                      <td>
                        {candidate ? (
                          <MemberValue
                            key={value}
                            member={candidate}
                            value={value}
                            disabled={!editing}
                            onChange={(next) => setValue(setting, next)}
                          />
                        ) : setting.valid ? (
                          value
                        ) : (
                          '已失效，套用時略過'
                        )}
                      </td>
                      <td>{candidate ? place(candidate) : '—'}</td>
                      {editing && (
                        <td>
                          <button
                            type="button"
                            aria-label={`移除 ${equipmentName} ${pointName}`}
                            onClick={() => removeMember(setting)}
                          >
                            移除
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {invalid > 0 && (
            <p className="hint">
              有 {invalid} 個成員失效（點位已刪除或不能控制），套用時會略過。
            </p>
          )}

          {editing && (
            <>
              <h3>加入設備</h3>
              <div className="control-groups__filters">
                <select
                  aria-label="子系統"
                  value={subsystem}
                  onChange={(event) => {
                    setSubsystem(event.target.value);
                    setPage('');
                  }}
                >
                  <option value="">全部子系統</option>
                  {site.enabledSubsystems.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="頁面"
                  value={page}
                  onChange={(event) => setPage(event.target.value)}
                >
                  <option value="">全部頁面</option>
                  {pages.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <input
                  type="search"
                  aria-label="搜尋設備或點位"
                  placeholder="搜尋設備或點位"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
                <button
                  type="button"
                  disabled={candidates.every(({ point }) =>
                    chosen.has(point.id),
                  )}
                  onClick={() => addMembers(candidates)}
                >
                  全部加入
                </button>
              </div>
              {candidates.length === 0 ? (
                <p className="hint">沒有符合條件的可控制點位。</p>
              ) : (
                <table className="control-groups__table">
                  <thead>
                    <tr>
                      <th scope="col">設備</th>
                      <th scope="col">點位</th>
                      <th scope="col">種類</th>
                      <th scope="col">子系統 · 頁面</th>
                      <th scope="col" />
                    </tr>
                  </thead>
                  <tbody>
                    {candidates.map((candidate) => (
                      <tr key={candidate.point.id}>
                        <td>{candidate.equipment.name}</td>
                        <td>{candidate.point.pointName}</td>
                        <td>{memberKindLabel[candidate.kind]}</td>
                        <td>{place(candidate)}</td>
                        <td>
                          {chosen.has(candidate.point.id) ? (
                            <span className="hint">已加入</span>
                          ) : (
                            <button
                              type="button"
                              aria-label={`加入 ${candidate.equipment.name} ${candidate.point.pointName}`}
                              onClick={() => addMembers([candidate])}
                            >
                              加入
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="control-groups__actions">
                <button
                  type="button"
                  className="danger"
                  disabled={write.isPending}
                  onClick={() => {
                    if (window.confirm(`刪除群組「${group.name}」？`))
                      write.mutate({ group, remove: true });
                  }}
                >
                  刪除群組
                </button>
                <small className="hint">修改立即生效。</small>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
