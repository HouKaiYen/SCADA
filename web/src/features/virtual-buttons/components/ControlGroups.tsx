import { useState } from 'react';
import { loadEquipmentData, siteInfo } from '@/features/equipment';
import { confirmAction, LoadError, LoadingBlock } from '@/shared/ui';
import { virtualFailure } from '../api/virtual-button-api';
import { useGroups } from '../hooks/use-groups';
import {
  addMembers,
  freeName,
  removeMember,
  setMemberValue,
} from '../model/group-edit';
import {
  groupCandidates,
  groupMembers,
  type ControlGroup,
  type GroupCandidate,
} from '../model/virtual-button';
import { GroupList } from './GroupList';
import { GroupMembers } from './GroupMembers';
import { GroupName } from './GroupName';
import { GroupPicker, type CandidateFilter } from './GroupPicker';

/**
 * 控制群組：挑選設備點位並為每一台設定要寫入的值，
 * 連動、排程或虛擬按鍵「套用」時，每台照自己的值寫入。
 */
export function ControlGroups({ editing }: { editing: boolean }) {
  const site = siteInfo();
  const [data] = useState(loadEquipmentData);
  const { list, groups, write, change } = useGroups();
  const [chosenId, setSelectedId] = useState<string>();
  const [filter, setFilter] = useState<CandidateFilter>({
    subsystem: '',
    page: '',
    query: '',
  });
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
      <GroupList
        groups={groups}
        selectedId={group?.id}
        editing={editing}
        onSelect={setSelectedId}
        onAdd={add}
      />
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

          <GroupMembers
            members={members}
            editing={editing}
            place={place}
            onValueChange={(setting, value) =>
              change(setMemberValue(group, setting, value))
            }
            onRemove={(setting) => change(removeMember(group, setting))}
          />

          {editing && (
            <>
              <GroupPicker
                site={site}
                all={groupCandidates(data)}
                chosen={new Set(group.members.map(({ pointId }) => pointId))}
                filter={filter}
                place={place}
                onFilterChange={setFilter}
                onAdd={(items) => change(addMembers(group, items))}
              />
              <div className="control-groups__actions">
                <button
                  type="button"
                  className="danger"
                  disabled={write.isPending}
                  onClick={async () => {
                    if (
                      await confirmAction({
                        action: '刪除',
                        message: `刪除群組「${group.name}」？`,
                        danger: true,
                      })
                    )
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
