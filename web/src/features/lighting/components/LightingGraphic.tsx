import { useState, type ReactNode } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { EquipmentIcon } from '@/shared/ui';
import {
  controlFailure,
  controlPoint,
  demoReadings,
  loadEquipmentData,
  switchValue,
} from '@/features/equipment';
import type { SitePage } from '@/features/site';
import {
  defaultLights,
  lightingDimmers,
  lightingSwitches,
  planSize,
  scaleLights,
} from '../model/lighting';
import { loadLights } from '../api/lighting-store';
import { LightingDimmers } from './LightingDimmers';
import { LightingLegend, LightingPlan, LightShape } from './LightingPlan';

/** 監控區照明：滑過開關顯示控制範圍，點選開關切換燈光。 */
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
  const pageId = floor.id;
  // 開關狀態取自伺服器的讀值；按下開關後在讀值更新前先顯示送出的指令，失敗時還原
  const data = loadEquipmentData();
  const [commands, setCommands] = useState<Record<string, boolean>>({});
  const [controlError, setControlError] = useState<string>();
  const switches = lightingSwitches(data, pageId, demoReadings).map((item) => ({
    ...item,
    on: commands[item.id] ?? item.on,
  }));
  function toggle(id: string, on: boolean) {
    const point = data.points.find((item) => item.id === id);
    if (!point) return;
    setControlError(undefined);
    setCommands((current) => ({ ...current, [id]: on }));
    controlPoint(id, switchValue(point, on)).catch((error: unknown) => {
      setCommands((current) => {
        const rest = { ...current };
        delete rest[id];
        return rest;
      });
      setControlError(controlFailure(error));
    });
  }
  const [levels, setLevels] = useState<Record<string, number>>({});
  const dimmers = lightingDimmers(data, pageId, demoReadings).map((item) => ({
    ...item,
    value: levels[item.id] ?? item.value,
  }));
  function dim(id: string, value: number) {
    setControlError(undefined);
    setLevels((current) => ({ ...current, [id]: value }));
    controlPoint(id, value).catch((error: unknown) => {
      setLevels((current) => {
        const rest = { ...current };
        delete rest[id];
        return rest;
      });
      setControlError(controlFailure(error));
    });
  }
  const [lights] = useState(
    () =>
      loadLights(pageId, image ?? planSize) ??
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
          ? '滑過開關可查看控制範圍，點選開關可切換燈光。'
          : '點選開關可切換燈光。'}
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
          {controlError && <p role="alert">{controlError}</p>}
          {switches.length === 0 && (
            <p>本頁尚無照明開關，請由工程人員在「設備與點位」新增。</p>
          )}
          <div
            className="lighting-preview__switches"
            role="group"
            aria-label="照明控制開關"
          >
            {switches.map(
              ({
                id,
                name,
                equipment,
                on,
                online,
                controllable,
                statusOnly,
              }) => (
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
                  <span
                    className="lighting-preview__status"
                    role="img"
                    aria-label={`${name}狀態：${!online ? '離線' : on ? '亮' : '滅'}`}
                  >
                    <EquipmentIcon
                      kind="light"
                      state={!online ? 'offline' : on ? 'on' : 'off'}
                    />
                  </span>
                  <button
                    type="button"
                    className="lighting-preview__toggle"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${equipment} ${name}`}
                    disabled={!controllable}
                    onFocus={(event) => {
                      if (event.currentTarget.matches(':focus-visible'))
                        setFocused(id);
                    }}
                    onBlur={() => setFocused(undefined)}
                    onClick={() => toggle(id, !on)}
                  >
                    <EquipmentIcon
                      kind="switch"
                      state={!controllable ? 'offline' : on ? 'on' : 'off'}
                    />
                    <span>
                      {statusOnly
                        ? '僅顯示'
                        : !controllable
                          ? '離線'
                          : on
                            ? '開啟'
                            : '關閉'}
                    </span>
                  </button>
                </div>
              ),
            )}
          </div>
          <LightingDimmers dimmers={dimmers} onSet={dim} />
        </div>
      </div>
    </section>
  );
}
