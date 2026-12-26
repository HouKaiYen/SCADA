import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import type { SitePage } from '@/features/site';
import { defaultLights, planSize, scaleLights } from '../model/lighting';
import { loadLights } from '../api/lighting-store';
import { Toast } from '@/shared/ui';
import { useLightingControls } from '../hooks/use-lighting-controls';
import { useLightingFocus } from '../hooks/use-lighting-focus';
import { LightingEquipmentCards } from './LightingEquipmentCards';
import { LightingLegend, LightingPlan } from './LightingPlan';
import { LightingRanges } from './LightingRanges';

/**
 * 監控區照明：右側是設備卡片（開關、狀態、調光），左側是平面圖上的燈具範圍，
 * 兩邊互相對照，滑過或點一下設備與範圍都會標示對方。
 */
export function LightingGraphic({
  floor,
  image,
  notice,
}: {
  floor: SitePage;
  image?: FloorPlanImage;
  /** 沒有平面圖時取代圖面，開關照常可用 */
  notice?: ReactNode;
}) {
  const {
    switches,
    dimmers,
    colorTemps,
    toggle,
    dim,
    controlError,
    clearControlError,
  } = useLightingControls(floor.id);
  const focus = useLightingFocus(switches);
  const [lights] = useState(
    () =>
      loadLights(floor.id, image ?? planSize) ??
      scaleLights(defaultLights(switches), planSize, image ?? planSize),
  );
  const { active, previewed, selected } = focus;
  const controlled = lights.filter(({ switchId }) =>
    previewed.includes(switchId),
  );
  const rangeNames = controlled.map(({ name }) => name).join('、');
  const hint = active
    ? `${active.equipment} 的控制範圍：${rangeNames || '尚未設定'}${selected === active.equipmentId ? '（已固定，再點一下或按 Esc 取消）' : ''}`
    : '滑過圖面上的範圍或右側的設備可互相對照，點一下固定。';

  return (
    <section
      className="panel wide lighting-preview lighting-preview--primary"
      aria-labelledby="lighting-title"
    >
      <h2 id="lighting-title">照明控制範圍</h2>
      <p>
        {image
          ? '滑過設備可查看它的控制範圍，滑過圖面上的範圍也能看到對應的設備，點一下固定。'
          : '點選開關可切換燈光。'}
      </p>
      <div className="lighting-preview__layout">
        <div
          className="lighting-preview__drawing"
          data-focus={focus.activeEquipment ? true : undefined}
        >
          {image ? (
            <>
              <LightingPlan
                image={image}
                role="img"
                aria-label={
                  active
                    ? `${active.equipment}控制${rangeNames || '範圍尚未設定'}`
                    : `${floor.name} 照明，黃色表示已開啟，藍框表示正在查看的控制範圍`
                }
              >
                <LightingRanges
                  lights={lights}
                  switches={switches}
                  previewed={previewed}
                  onHover={focus.hover}
                  onSelect={focus.select}
                />
              </LightingPlan>
              <LightingLegend />
              <p
                className="lighting-preview__hint"
                aria-live="polite"
                title={hint}
              >
                {hint}
              </p>
            </>
          ) : (
            notice
          )}
        </div>
        <div>
          <h3 className="lighting-preview__controls-title">照明控制</h3>
          {controlError && (
            <Toast
              tone="error"
              sticky
              title="控制沒有執行"
              onClose={clearControlError}
            >
              <p>{controlError}</p>
            </Toast>
          )}
          {switches.length === 0 && (
            <p>本頁尚無照明開關，請由工程人員在「設備與點位」新增。</p>
          )}
          <LightingEquipmentCards
            switches={switches}
            dimmers={dimmers}
            colorTemps={colorTemps}
            previewedEquipment={focus.activeEquipment}
            selectedEquipment={selected}
            onToggle={toggle}
            onDim={dim}
            onEnter={focus.hover}
            onLeave={() => focus.hover(undefined)}
            onTouch={focus.touch}
            onSelect={focus.select}
            onFocus={focus.focusSwitch}
            onBlur={() => focus.focusSwitch(undefined)}
          />
        </div>
      </div>
    </section>
  );
}
