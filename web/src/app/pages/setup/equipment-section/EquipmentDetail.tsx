import type { ModbusConnection } from '@/features/communication';
import {
  energySubsystem,
  EquipmentPagesField,
  HomePageOptions,
  siteInfo,
  type Equipment,
  type EquipmentData,
  updatedEquipmentData,
} from '@/features/equipment';
import type { useBoardPlacement } from '@/features/point-board';
import { hasPages } from '@/features/subsystems';
import { pointLinks } from '../point-links';
import { EquipmentDisplayFields } from './EquipmentDisplayFields';
import { EquipmentHeadFields } from './EquipmentHeadFields';
import { EquipmentTemplateAction } from './EquipmentTemplateAction';
import { EquipmentLivePreview } from './EquipmentLivePreview';
import { EquipmentPointsSection } from './EquipmentPointsSection';
import type { EquipmentSelection } from './use-equipment-selection';
import type { usePointBinding } from './use-point-binding';

/** 中間的設備內容：設備欄位、點位與預覽。 */
export function EquipmentDetail({
  equipment,
  data,
  connections,
  selection,
  binding,
  boardPlacement,
  onChange,
  onRemove,
  onCopy,
}: {
  equipment: Equipment;
  data: EquipmentData;
  connections: readonly ModbusConnection[];
  selection: EquipmentSelection;
  binding: ReturnType<typeof usePointBinding>;
  boardPlacement: ReturnType<typeof useBoardPlacement>;
  onChange: (next: EquipmentData) => void;
  onRemove: () => void;
  onCopy: () => void;
}) {
  const points = data.points.filter(
    (item) => item.equipmentId === equipment.id,
  );
  const update = (values: Partial<Equipment>) =>
    onChange(updatedEquipmentData(data, equipment, values));
  const hasHomePage = hasPages(equipment.subsystemId);

  return (
    <>
      <div className="equipment-summary">
        <EquipmentHeadFields
          equipment={equipment}
          onUpdate={update}
          onRemove={onRemove}
          onCopy={onCopy}
          templateAction={
            <EquipmentTemplateAction data={data} equipmentId={equipment.id} />
          }
        />

        <div
          className="equipment-summary__display"
          role="group"
          aria-label="設備顯示與頁面"
        >
          <EquipmentPagesField
            key={equipment.id}
            equipment={equipment}
            onPlacementsChange={(placements) => update({ placements })}
            boardPlacement={boardPlacement}
          />
          {hasHomePage && (
            <label className="equipment-summary__home">
              所在頁面
              <select
                value={equipment.pageId}
                onChange={(event) => update({ pageId: event.target.value })}
              >
                {!equipment.pageId && <option value="">（請選擇）</option>}
                <HomePageOptions
                  pages={siteInfo().homePagesOf(equipment.subsystemId)}
                />
              </select>
            </label>
          )}
          {equipment.subsystemId !== energySubsystem && (
            <EquipmentDisplayFields
              equipment={equipment}
              points={points}
              onUpdate={update}
            />
          )}
          {hasHomePage && !equipment.pageId && (
            <p className="hint equipment-summary__home-note">
              這台設備沒有所在頁面，請選擇頁面。
            </p>
          )}
        </div>
        {pointLinks.alarmTargetField({ equipment, data, onChange })}
      </div>

      <div className="detail-main">
        <EquipmentPointsSection
          equipment={equipment}
          data={data}
          connections={connections}
          selection={selection}
          binding={binding}
          onChange={onChange}
          onUpdate={update}
        />
        <EquipmentLivePreview
          equipment={equipment}
          data={data}
          onUpdate={update}
        />
      </div>
    </>
  );
}
