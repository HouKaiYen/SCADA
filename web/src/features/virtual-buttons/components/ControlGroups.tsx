import { useState } from 'react';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import {
  loadControlGroups,
  saveControlGroups,
} from '../api/virtual-button-store';
import {
  groupCandidates,
  groupMembers,
  memberKindLabel,
  type ControlGroup,
  type GroupCandidate,
} from '../model/virtual-button';

/** 每台設備要寫入的值，選法與設備卡片一致：按鈕給選單、滑桿給滑桿、其他數值填數字。 */
function MemberValue({
  member,
  value,
  disabled,
  onChange,
}: {
  member: GroupCandidate;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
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
          onChange={(event) => onChange(Number(event.target.value))}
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
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {point.unit && <span>{point.unit}</span>}
    </span>
  );
}

/**
 * 【畫面範例】控制群組：挑選設備點位並為每一台設定要寫入的值，
 * 連動、排程或虛擬按鍵「套用」時，每台照自己的值寫入。
 */
export function ControlGroups({ editing }: { editing: boolean }) {
  const site = siteInfo();
  const [data] = useState(loadEquipmentData);
  const [groups, setGroups] = useState(loadControlGroups);
  const [selectedId, setSelectedId] = useState(groups[0]?.id);
  const [subsystem, setSubsystem] = useState('');
  const [page, setPage] = useState('');
  const [query, setQuery] = useState('');
  const group = groups.find(({ id }) => id === selectedId);

  function persist(next: ControlGroup[]) {
    setGroups(next);
    saveControlGroups(next);
  }
  const change = (next: ControlGroup) =>
    persist(groups.map((item) => (item.id === next.id ? next : item)));
  const duplicate =
    !!group &&
    groups.some(
      (item) => item.id !== group.id && item.name.trim() === group.name.trim(),
    );

  function add() {
    const next: ControlGroup = {
      id: crypto.randomUUID(),
      name: `新群組 ${groups.length + 1}`,
      members: [],
    };
    persist([...groups, next]);
    setSelectedId(next.id);
  }

  const members = group ? groupMembers(data, group) : [];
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
          .map(({ point, initial }) => ({ pointId: point.id, value: initial })),
      ],
    });
  const removeMember = (pointId: string) =>
    group &&
    change({
      ...group,
      members: group.members.filter((item) => item.pointId !== pointId),
    });
  const setValue = (pointId: string, value: number) =>
    group &&
    change({
      ...group,
      members: group.members.map((item) =>
        item.pointId === pointId ? { ...item, value } : item,
      ),
    });
  const pages = subsystem
    ? site.pagesOf(subsystem as Parameters<typeof site.pagesOf>[0])
    : site.pages;
  const place = ({ equipment }: GroupCandidate) =>
    [site.subsystemName(equipment.subsystemId), site.pageName(equipment.pageId)]
      .filter(Boolean)
      .join(' · ');

  return (
    <div className="control-groups">
      <section className="panel control-groups__list">
        <div className="control-groups__head">
          <h2>控制群組（範例）</h2>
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
                  aria-pressed={item.id === selectedId}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span>{item.name || '（未命名）'}</span>
                  <small>{item.members.length} 台設備</small>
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
          <label className="control-groups__name">
            名稱
            <input
              value={group.name}
              maxLength={30}
              disabled={!editing}
              aria-invalid={duplicate || !group.name.trim()}
              onChange={(event) =>
                change({ ...group, name: event.target.value })
              }
            />
            {duplicate && (
              <span role="alert" className="field-error">
                已有同名群組
              </span>
            )}
          </label>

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
                {members.map((member) => (
                  <tr key={member.point.id}>
                    <td>{member.equipment.name}</td>
                    <td>{member.point.pointName}</td>
                    <td>{memberKindLabel[member.kind]}</td>
                    <td>
                      <MemberValue
                        member={member}
                        value={member.value}
                        disabled={!editing}
                        onChange={(value) => setValue(member.point.id, value)}
                      />
                    </td>
                    <td>{place(member)}</td>
                    {editing && (
                      <td>
                        <button
                          type="button"
                          aria-label={`移除 ${member.equipment.name} ${member.point.pointName}`}
                          onClick={() => removeMember(member.point.id)}
                        >
                          移除
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {group.members.length > members.length && (
            <p className="hint">
              有 {group.members.length - members.length}{' '}
              台設備的點位已刪除或不能控制，套用時會略過。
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
                  onClick={() => {
                    const rest = groups.filter(({ id }) => id !== group.id);
                    persist(rest);
                    setSelectedId(rest[0]?.id);
                  }}
                >
                  刪除群組
                </button>
                <small className="hint">修改立即生效（範例存在瀏覽器）。</small>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
