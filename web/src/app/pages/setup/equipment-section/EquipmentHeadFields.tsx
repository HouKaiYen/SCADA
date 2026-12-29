import type { ReactNode } from 'react';
import {
  siteInfo,
  type Equipment,
  subsystemChange,
} from '@/features/equipment';
import { SubsystemSelect } from '@/features/subsystems';

/** 所有設備共用的名稱、子系統與操作。 */
export function EquipmentHeadFields({
  equipment,
  onUpdate,
  onRemove,
  onCopy,
  templateAction,
}: {
  equipment: Equipment;
  onUpdate: (values: Partial<Equipment>) => void;
  onRemove: () => void;
  onCopy: () => void;
  templateAction: ReactNode;
}) {
  const site = siteInfo();
  return (
    <div className="equipment-head" role="group" aria-label="設備基本資料">
      <label>
        設備名稱
        <input
          value={equipment.name}
          onChange={(event) => onUpdate({ name: event.target.value })}
        />
      </label>
      <label>
        子系統
        <SubsystemSelect
          items={site.enabledSubsystems}
          value={equipment.subsystemId}
          onSelect={(subsystemId) =>
            onUpdate(subsystemChange(equipment, subsystemId, site.homePagesOf))
          }
        />
      </label>
      <div className="equipment-head__actions">
        {templateAction}
        <button type="button" className="equipment-head__copy" onClick={onCopy}>
          複製設備
        </button>
        <button type="button" className="danger" onClick={onRemove}>
          刪除設備
        </button>
      </div>
    </div>
  );
}
