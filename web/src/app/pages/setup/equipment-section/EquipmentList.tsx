import type { ReactNode } from 'react';

import {
  equipmentStatus,
  pointsOf,
  siteInfo,
  useEditLocks,
  type EquipmentData,
} from '@/features/equipment';
import { SubsystemSelect } from '@/features/subsystems';
import { StatusBadge } from '@/shared/ui';
import type { EquipmentFilter } from './use-equipment-filter';

/** 左側設備清單：篩選、新增與選取設備；children 放新增或複製的表單。 */
export function EquipmentList({
  data,
  filter,
  selected,
  onSelect,
  onAdd,
  children,
}: {
  data: EquipmentData;
  filter: EquipmentFilter;
  selected?: string;
  onSelect: (id: string) => void;
  onAdd: () => void;
  children?: ReactNode;
}) {
  const site = siteInfo();
  const locks = useEditLocks().data ?? [];
  const { equipmentList } = filter;

  /** 他人（含自己的另一個分頁）正在編輯某台設備時的編輯者。 */
  const editors = new Map<string, string>();
  for (const item of locks) {
    if (!item.mine && !editors.has(item.equipmentId)) {
      editors.set(item.equipmentId, item.user);
    }
  }

  return (
    <aside className="panel equipment-list" aria-label="設備清單">
      <div className="equipment-list-head">
        <h3>設備（{equipmentList.length}）</h3>
        <button type="button" className="primary" onClick={onAdd}>
          ＋ 新增設備
        </button>
      </div>
      <div className="equipment-filters">
        <SubsystemSelect
          aria-label="篩選子系統"
          items={site.enabledSubsystems}
          allLabel="全部子系統"
          value={filter.subsystemFilter}
          onSelect={filter.selectSubsystem}
        />
        <select
          aria-label="篩選頁面"
          value={filter.floorFilter}
          onChange={(event) => filter.setFloorFilter(event.target.value)}
        >
          <option value="all">全部頁面</option>
          {[...filter.filterFloors].reverse().map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </div>
      {children}
      <ul>
        {equipmentList.length === 0 && (
          <li className="hint">沒有符合的設備。</li>
        )}
        {equipmentList.map((item) => {
          const count = pointsOf(data.points, item.id).length;
          const editor = editors.get(item.id);
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === selected ? 'true' : undefined}
                onClick={() => onSelect(item.id)}
              >
                <strong>{item.name}</strong>
                <small>
                  {site.subsystemName(item.subsystemId)}｜
                  {item.pageId && `${site.pageName(item.pageId)}｜`}
                  {count} 點
                </small>
                <StatusBadge status={equipmentStatus(item.id, data)} />
                {editor && (
                  <small className="edit-lock-badge">{editor}編輯中</small>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
