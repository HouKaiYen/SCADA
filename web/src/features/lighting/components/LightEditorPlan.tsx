import { useEffect, useRef, type PointerEvent } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import { useLightMarquee } from '../hooks/use-light-marquee';
import { useLightSelection } from '../hooks/use-light-selection';
import { useLightShortcuts } from '../hooks/use-light-shortcuts';
import { useLightTransform } from '../hooks/use-light-transform';
import {
  combinePicks,
  copyLights,
  invertPicks,
  pickAll,
  picksInBox,
  removePicks,
  replaceLights,
  togglePick,
  type LightPick,
  type Picks,
} from '../model/light-selection';
import { movePicks, picksCenter } from '../model/light-transform';
import type { AreaLight, Light, VertexKey } from '../model/lighting';
import { LightCanvasToolbar } from './LightCanvasToolbar';
import { AreaHandles, AxisGizmo, AxisGuide } from './LightHandles';
import { LightingPlan, LightShape } from './LightingPlan';

/** 照明編輯圖面，操作比照 Blender：物件模式選取整個燈具，編輯模式改區域的點、線、面。 */
export function LightEditorPlan({
  pageName,
  image,
  lights,
  selectedIds,
  activeSwitchId,
  isHighlighted,
  onSelect,
  onPreview,
  onMoved,
  onChange,
}: {
  pageName: string;
  image: FloorPlanImage;
  lights: readonly Light[];
  selectedIds: readonly string[];
  /** 以藍框標示此開關控制的所有燈具 */
  activeSwitchId?: string;
  /** 滑鼠在側邊清單指到的燈具，或所指開關控制的燈具 */
  isHighlighted: (light: Light) => boolean;
  onSelect: (ids: readonly string[]) => void;
  /** 變形中的內容，尚不算一步 */
  onPreview: (lights: readonly Light[]) => void;
  onMoved: (before: readonly Light[]) => void;
  /** step 相同的連續變更算同一步 */
  onChange: (lights: readonly Light[], step?: string) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef({ clientX: 0, clientY: 0 });
  const nudges = useRef(0);
  const { mode, selectable, picks, select, changeMode, toggleEditing } =
    useLightSelection({ lights, selectedIds, onSelect });
  const { transform, start } = useLightTransform({
    svg,
    size: image,
    lights,
    onPreview,
    onMoved,
  });
  const { marquee, armed, armMarquee, startMarquee } = useLightMarquee(
    svg,
    (box, how) =>
      select(combinePicks(picks, picksInBox(selectable, box, mode), how)),
  );
  const isObject = mode === 'object';
  // 框選中即時標示放開後的選取
  const shown = marquee
    ? combinePicks(
        picks,
        picksInBox(selectable, marquee.box, mode),
        marquee.how,
      )
    : picks;

  useEffect(() => {
    function track({ clientX, clientY }: globalThis.PointerEvent) {
      pointer.current = { clientX, clientY };
    }
    window.addEventListener('pointermove', track);
    return () => window.removeEventListener('pointermove', track);
  }, []);

  function remove(removed: Picks) {
    const next = removePicks(lights, removed);
    if (next === lights) return;
    onChange(next);
    select([]);
  }

  function duplicate() {
    const copies = isObject ? copyLights(lights, picks) : [];
    if (!copies.length) return;
    const base = [...lights, ...copies];
    const copied = copies.map(({ id }) => ({ id }));
    onPreview(base);
    select(copied);
    start('grab', copied, pointer.current, {
      base,
      moved: true,
      onCancel: () => select(picks),
    });
  }

  useLightShortcuts({
    toggleEditing: lights.some(({ kind }) => kind === 'area')
      ? toggleEditing
      : undefined,
    changeMode,
    armMarquee,
    selectAll: () => select(pickAll(selectable, mode)),
    selectNone: () => select([]),
    invert: () => select(invertPicks(selectable, picks, mode)),
    begin: (operation) => {
      if (picks.length) start('grab', picks, pointer.current, { operation });
    },
    duplicate,
    remove: () => remove(picks),
    nudge: (dx, dy, repeat) => {
      if (!picks.length) return;
      // 按住不放算同一步
      if (!repeat) nudges.current += 1;
      onChange(
        movePicks(lights, picks, dx, dy, image),
        `nudge-${nudges.current}`,
      );
    },
  });

  /** 從空白處或按住 Shift、Ctrl 開始框選；沒有拖曳時點選 target，點空白處取消選取。 */
  function beginMarquee(event: PointerEvent, target?: LightPick) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const keeps = event.shiftKey || event.ctrlKey;
    startMarquee(event, () => {
      if (target) select(togglePick(picks, target));
      else if (!keeps) select([]);
    });
  }

  /** 拖曳已選取的項目時整組一起移動，只點一下則改為只選它。 */
  function pickAndDrag(
    event: PointerEvent,
    target: LightPick,
    base?: readonly Light[],
  ) {
    if (!base && (event.shiftKey || event.ctrlKey)) {
      beginMarquee(event, target);
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    const current = picks.find(({ id }) => id === target.id);
    const included =
      !base &&
      current !== undefined &&
      (target.keys ?? []).every((key) => current.keys?.includes(key));
    if (!included) select([target]);
    start('drag', included ? picks : [target], event, {
      base,
      // 新增角點但沒有拖曳時不會新增，也就沒有可選的角點
      onClick: () => select(base ? [] : [target]),
    });
  }

  function handlesOf(light: AreaLight) {
    if (mode === 'object') return null;
    const pick = (keys: readonly VertexKey[]) => ({ id: light.id, keys });
    return (
      <AreaHandles
        key={light.id}
        light={light}
        mode={mode}
        picked={shown.find(({ id }) => id === light.id)?.keys ?? []}
        onPick={(event, keys, base) =>
          pickAndDrag(event, pick(keys), base && replaceLights(lights, [base]))
        }
        onFocusPick={(keys) => select([pick(keys)])}
        onRemove={(keys) => remove([pick(keys)])}
      />
    );
  }

  return (
    <div className="light-canvas">
      <LightCanvasToolbar
        mode={mode}
        onModeChange={changeMode}
        transform={transform}
        armed={armed}
      />
      <LightingPlan
        image={image}
        ref={svg}
        aria-label={`${pageName} 照明編輯圖面`}
        data-armed={armed || undefined}
        onPointerDown={(event) => beginMarquee(event)}
      >
        {lights.map((light) => {
          const picked = isObject && shown.some(({ id }) => id === light.id);
          return (
            <g
              key={light.id}
              className="lighting-preview__circuit light-editable"
              // 框選中只標示框到的燈具
              data-previewed={
                isObject && !marquee && light.switchId === activeSwitchId
              }
              data-selected={picked}
              data-highlighted={isHighlighted(light)}
              data-inactive={!selectable.includes(light) || undefined}
              tabIndex={isObject ? 0 : -1}
              role="button"
              aria-pressed={picked}
              aria-label={`${light.name} ${light.id}，方向鍵移動`}
              // 編輯模式按在區域上與按在空白處相同
              onPointerDown={(event) =>
                isObject
                  ? pickAndDrag(event, { id: light.id })
                  : beginMarquee(event)
              }
              onFocus={(event) => {
                if (isObject && event.currentTarget.matches(':focus-visible'))
                  select([{ id: light.id }]);
              }}
            >
              <LightShape light={light} />
            </g>
          );
        })}
        {selectable.map((light) =>
          light.kind === 'area' ? handlesOf(light) : null,
        )}
        {transform?.axis && (
          <AxisGuide
            axis={transform.axis}
            size={image}
            center={transform.center}
          />
        )}
        {picks.length > 0 && !marquee && transform?.kind !== 'grab' && (
          <AxisGizmo
            center={picksCenter(lights, picks)}
            onStart={(event, axis) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              start('drag', picks, event, { axis });
            }}
          />
        )}
        {marquee && (
          <rect
            className="light-marquee"
            x={marquee.box.left}
            y={marquee.box.top}
            width={marquee.box.right - marquee.box.left}
            height={marquee.box.bottom - marquee.box.top}
          />
        )}
      </LightingPlan>
    </div>
  );
}
