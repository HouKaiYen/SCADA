import {
  HomePageOptions,
  siteInfo,
  type Equipment,
} from '@/features/equipment';
import { hasPages, SubsystemSelect } from '@/features/subsystems';

/** 設備名稱、子系統、頁面與刪除、複製。 */
export function EquipmentHeadFields({
  equipment,
  onUpdate,
  onRemove,
  onCopy,
}: {
  equipment: Equipment;
  onUpdate: (values: Partial<Equipment>) => void;
  onRemove: () => void;
  onCopy: () => void;
}) {
  const site = siteInfo();
  return (
    <div className="equipment-head">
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
            onUpdate({
              subsystemId,
              pageId: hasPages(subsystemId)
                ? (site.homePagesOf(subsystemId)[0]?.id ?? equipment.pageId)
                : '',
            })
          }
        />
      </label>
      {hasPages(equipment.subsystemId) && (
        <label>
          頁面
          <select
            value={equipment.pageId}
            onChange={(event) => onUpdate({ pageId: event.target.value })}
          >
            {!equipment.pageId && <option value="">（請選擇）</option>}
            <HomePageOptions pages={site.homePagesOf(equipment.subsystemId)} />
          </select>
        </label>
      )}
      {hasPages(equipment.subsystemId) && !equipment.pageId && (
        <p className="hint">這台設備沒有所在頁面，請選擇頁面。</p>
      )}
      <button type="button" onClick={onRemove}>
        刪除設備
      </button>
      <button type="button" onClick={onCopy}>
        複製設備
      </button>
    </div>
  );
}
