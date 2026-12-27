import { equipmentOfLight } from '../model/lighting-controls';
import { type Light, type LightingSwitch } from '../model/lighting';
import { cardId } from './LightingEquipmentCards';
import { LightShape } from './LightingPlan';

/**
 * 圖面上的燈具範圍：開關亮時顯示黃色，滑過或點選時與右側的設備卡片互相對照
 * （原生提示顯示設備與範圍名稱，點選後捲動到該設備的卡片）。
 */
export function LightingRanges({
  lights,
  switches,
  previewed,
  onHover,
  onSelect,
}: {
  lights: readonly Light[];
  switches: readonly LightingSwitch[];
  /** 正在標示範圍的開關 */
  previewed: readonly string[];
  onHover: (equipmentId: string | undefined) => void;
  onSelect: (equipmentId: string) => void;
}) {
  return lights.map((light) => {
    const owner = equipmentOfLight(light, switches);
    const control = switches.find(({ id }) => id === light.switchId);
    return (
      <g
        key={light.id}
        className="lighting-preview__circuit"
        data-previewed={previewed.includes(light.switchId)}
        data-linked={owner ? true : undefined}
        data-lit={Boolean(control?.online && control.on)}
        data-offline={(control && !control.online) || undefined}
        onPointerEnter={(event) => {
          if (owner && event.pointerType === 'mouse')
            onHover(owner.equipmentId);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') onHover(undefined);
        }}
        onClick={() => {
          if (!owner) return;
          onSelect(owner.equipmentId);
          document
            .getElementById(cardId(owner.equipmentId))
            ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }}
      >
        {owner && (
          <title>{`${owner.equipment}：${light.name}（點一下固定）`}</title>
        )}
        <LightShape light={light} />
      </g>
    );
  });
}
