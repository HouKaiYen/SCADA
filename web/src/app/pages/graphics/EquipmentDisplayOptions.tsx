import {
  canPin,
  isPinned,
  placedOn,
  useEquipmentData,
} from '@/features/equipment';
import type { EquipmentDisplay, GraphicLayout } from '@/features/graphics';
import type { GraphicLayoutDraft } from './use-graphic-layout';

export function EquipmentDisplayOptions({
  subsystemId,
  pageId,
  layout,
  updateLayout,
}: {
  subsystemId: string;
  pageId: string;
  layout: GraphicLayout;
  updateLayout: GraphicLayoutDraft['updateLayout'];
}) {
  const data = useEquipmentData();
  const cameras = subsystemId === 'surveillance';
  const devices = data.equipment.filter(
    (item) =>
      item.subsystemId === subsystemId &&
      placedOn(item, { subsystemId, pageId }) &&
      (!cameras || canPin(item)),
  );
  if (!devices.length) return null;
  const byId = new Map(
    layout.equipmentDisplay?.map((item) => [item.equipmentId, item]),
  );
  function change(next: EquipmentDisplay) {
    updateLayout((current) => ({
      ...current,
      equipmentDisplay: [
        ...(current.equipmentDisplay ?? []).filter(
          (item) => item.equipmentId !== next.equipmentId,
        ),
        next,
      ],
    }));
  }
  return (
    <fieldset className="graphic-options">
      <legend>設備顯示設定</legend>
      <small>同一台設備在各頁共用設定，請在所屬子系統調整。</small>
      <div className="graphic-options__list">
        {devices.map((item) => {
          const value = byId.get(item.id) ?? {
            equipmentId: item.id,
            showMarkerName: layout.showLabels,
            showBesidePlan: isPinned(item),
          };
          function option(
            key: 'showMarkerName' | 'showBesidePlan',
            label: string,
          ) {
            return (
              <label>
                <input
                  type="checkbox"
                  aria-label={item.name + ' ' + label}
                  checked={value[key]}
                  onChange={(event) =>
                    change({ ...value, [key]: event.target.checked })
                  }
                />
                {label}
              </label>
            );
          }
          return (
            <div className="graphic-options__row" key={item.id}>
              <strong>{item.name}</strong>
              {!cameras && option('showMarkerName', '在標記下方顯示設備名稱')}
              {canPin(item) &&
                option(
                  'showBesidePlan',
                  cameras ? '在影像下方顯示卡片' : '顯示在平面圖旁',
                )}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
