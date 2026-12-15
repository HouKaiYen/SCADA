import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan/FloorPlan';
import { EquipmentIcon } from '@/shared/ui/EquipmentIcon';
import { demoReadings, loadIo } from '@/features/io/io-store';
import type { SiteFloor } from '@/features/site/site-floors';
import {
  defaultLights,
  lightingSwitches,
  planSize,
  scaleLights,
} from './lighting';
import { loadLights } from './lighting-store';
import { LightingLegend, LightingPlan, LightShape } from './LightingPlan';

/** 監控區照明：滑過開關顯示控制範圍，點選開關切換燈光。 */
export function LightingGraphic({
  floor,
  image,
  notice,
}: {
  floor: SiteFloor;
  image?: FloorPlanImage;
  /** 沒有平面圖時取代圖面，開關照常可用 */
  notice?: ReactNode;
}) {
  const floorId = floor.id;
  const [switches, setSwitches] = useState(() =>
    lightingSwitches(loadIo(), floorId, demoReadings),
  );
  const [lights] = useState(
    () =>
      loadLights(floorId, image ?? planSize) ??
      scaleLights(defaultLights(switches), planSize, image ?? planSize),
  );
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [touched, setTouched] = useState<string>();
  const previewed = hovered ?? focused ?? touched;
  const active = switches.find(({ id }) => id === previewed);
  const controlled = lights.filter(
    ({ switchId }) => active && switchId === active.id,
  );

  return (
    <section
      className="panel wide lighting-preview lighting-preview--primary"
      aria-labelledby="lighting-title"
    >
      <h2 id="lighting-title">照明控制範圍</h2>
      <p>
        {image
          ? '滑過開關可查看控制範圍，點選開關可切換示範燈光。'
          : '點選開關可切換示範燈光。'}
      </p>
      <div className="lighting-preview__layout">
        <div className="lighting-preview__drawing">
          {image ? (
            <>
              <LightingPlan
                image={image}
                role="img"
                aria-label={
                  active
                    ? `${active.name}控制${controlled.map(({ name }) => name).join('、') || '範圍尚未設定'}`
                    : `${floor.name} 照明，黃色表示已開啟，藍框表示正在查看的控制範圍`
                }
              >
                {lights.map((light) => (
                  <g
                    key={light.id}
                    className="lighting-preview__circuit"
                    data-previewed={controlled.includes(light)}
                    data-lit={switches.some(
                      ({ id, on, online }) =>
                        online && on && id === light.switchId,
                    )}
                  >
                    <LightShape light={light} />
                  </g>
                ))}
              </LightingPlan>
              <LightingLegend />
            </>
          ) : (
            notice
          )}
        </div>
        <div>
          <h3 className="lighting-preview__controls-title">照明控制</h3>
          {switches.length === 0 && (
            <p>本頁尚無照明開關，請由工程人員在「設備與點位」新增。</p>
          )}
          <div
            className="lighting-preview__switches"
            role="group"
            aria-label="照明控制開關"
          >
            {switches.map(({ id, name, equipment, on, online }) => (
              <div
                className="lighting-preview__switch-row"
                data-previewed={previewed === id}
                key={id}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHovered(id);
                }}
                onPointerLeave={(event) => {
                  if (event.pointerType === 'mouse') setHovered(undefined);
                }}
                onPointerDown={(event) => {
                  if (event.pointerType === 'touch') setTouched(id);
                }}
              >
                <div>
                  <strong>{name}</strong>
                  <small>{equipment}</small>
                </div>
                <button
                  type="button"
                  className="lighting-preview__toggle"
                  role="switch"
                  aria-checked={on}
                  aria-label={`${equipment} ${name}`}
                  disabled={!online}
                  onFocus={(event) => {
                    if (event.currentTarget.matches(':focus-visible'))
                      setFocused(id);
                  }}
                  onBlur={() => setFocused(undefined)}
                  onClick={() =>
                    setSwitches((current) =>
                      current.map((item) =>
                        item.id === id ? { ...item, on: !item.on } : item,
                      ),
                    )
                  }
                >
                  <EquipmentIcon
                    kind="switch"
                    state={!online ? 'offline' : on ? 'on' : 'off'}
                  />
                  <span>{!online ? '離線' : on ? '開啟' : '關閉'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
