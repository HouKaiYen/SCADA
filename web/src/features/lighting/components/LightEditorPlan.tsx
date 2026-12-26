import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import {
  lightsInBox,
  removeVertices,
  replaceLights,
  ringKeys,
  ringsOf,
  selectionCenter,
  type AreaLight,
  type Light,
  type VertexKey,
} from '../model/lighting';
import { arrows, editModes, type EditMode } from '../model/edit-mode';
import { LightingPlan, LightShape } from './LightingPlan';
import { AreaHandles, AxisGizmo, AxisGuide } from './LightHandles';
import { LightCanvasToolbar } from './LightCanvasToolbar';
import { useLightMarquee } from '../hooks/use-light-marquee';
import { translate, useLightTransform } from '../hooks/use-light-transform';

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, select, textarea');

/** 照明編輯圖面：框選或多選燈具，單選區域時以點、線、面調整形狀；拖曳或按 G 移動，可鎖定 X、Y 軸。 */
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
  /** 移動中的內容，尚不算一步 */
  onPreview: (lights: readonly Light[]) => void;
  onMoved: (before: readonly Light[]) => void;
  /** step 相同的連續變更算同一步 */
  onChange: (lights: readonly Light[], step?: string) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef({ clientX: 0, clientY: 0 });
  const nudges = useRef(0);
  const [mode, setMode] = useState<EditMode>('vertex');
  const [pick, setPick] = useState<{
    id: string;
    keys: readonly VertexKey[];
  }>();
  const { transform, start } = useLightTransform({
    svg,
    size: image,
    lights,
    onPreview,
    onMoved,
  });
  const { box, startMarquee } = useLightMarquee(svg);
  const boxed = box && lightsInBox(lights, box).map(({ id }) => id);
  const marked = boxed ?? selectedIds;
  const selection = lights.filter(({ id }) => selectedIds.includes(id));
  // 只選一個區域時才編輯形狀
  const selected =
    selection.length === 1 && selection[0].kind === 'area'
      ? selection[0]
      : undefined;
  const existing = selected
    ? ringsOf(selected).flatMap((_, ring) => ringKeys(selected, ring))
    : [];
  const picked =
    pick && pick.id === selected?.id
      ? pick.keys.filter((key) => existing.includes(key))
      : [];
  const setPicked = (id: string, keys: readonly VertexKey[]) =>
    setPick({ id, keys });

  function changeMode(next: EditMode) {
    setMode(next);
    setPick(undefined);
  }

  function toggle(id: string) {
    onSelect(
      selectedIds.includes(id)
        ? selectedIds.filter((other) => other !== id)
        : [...selectedIds, id],
    );
  }

  /** 從空白處或按住 Shift 開始框選；沒有拖曳時視為點選 light。 */
  function beginMarquee(event: PointerEvent, light?: Light) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const adding = event.shiftKey || event.ctrlKey;
    startMarquee(event, {
      onClick: () => {
        if (light) toggle(light.id);
        else if (!adding) onSelect([]);
      },
      onFinish: (area) => {
        const ids = lightsInBox(lights, area).map(({ id }) => id);
        onSelect(adding ? [...new Set([...selectedIds, ...ids])] : ids);
      },
    });
  }

  function dragLight(event: PointerEvent, light: Light) {
    if (event.shiftKey || event.ctrlKey) {
      beginMarquee(event, light);
      return;
    }
    if (event.button !== 0) return;
    event.stopPropagation();
    setPick(undefined);
    // 拖曳多選中的燈具時整組一起移動，只點一下則改為只選它
    if (selection.length > 1 && selectedIds.includes(light.id)) {
      start('drag', selection, [], event, {
        onClick: () => onSelect([light.id]),
      });
      return;
    }
    onSelect([light.id]);
    start('drag', [light], [], event);
  }

  function pickAndDrag(
    event: PointerEvent,
    light: AreaLight,
    keys: readonly VertexKey[],
    base?: AreaLight,
  ) {
    if (event.button !== 0) return;
    event.stopPropagation();
    const included = !base && keys.every((key) => picked.includes(key));
    if (event.shiftKey && !base) {
      setPicked(
        light.id,
        included
          ? picked.filter((key) => !keys.includes(key))
          : [...new Set([...picked, ...keys])],
      );
      return;
    }
    // 拖曳已選取的元素時，整組一起移動
    const next = included ? picked : keys;
    setPicked(light.id, next);
    start('drag', [base ?? light], next, event);
  }

  function removePicked(light: AreaLight, keys: readonly VertexKey[]) {
    const next = removeVertices(light, keys);
    if (next.points === light.points && next.holes === light.holes) return;
    onChange(replaceLights(lights, [next]));
    setPick(undefined);
  }

  function removeSelection() {
    if (selected && picked.length) {
      removePicked(selected, picked);
      return;
    }
    onChange(lights.filter((light) => !selection.includes(light)));
    onSelect([]);
  }

  // 每次繪製後重新註冊，讓快捷鍵使用最新的選取
  useEffect(() => {
    function track({ clientX, clientY }: globalThis.PointerEvent) {
      pointer.current = { clientX, clientY };
    }
    function shortcut(event: KeyboardEvent) {
      if (
        transform ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        isTyping(event.target)
      )
        return;
      const nextMode = editModes.find(({ code }) => code === event.code);
      const arrow = arrows[event.code];
      if (nextMode) changeMode(nextMode.mode);
      else if (event.code === 'KeyA') {
        if (selected) setPicked(selected.id, existing);
        else onSelect(lights.map(({ id }) => id));
      } else if (!selection.length) return;
      else if (event.code === 'KeyG')
        start('grab', selection, picked, pointer.current);
      else if (event.code === 'Escape') {
        if (picked.length) setPick(undefined);
        else onSelect([]);
      } else if (event.code === 'Delete') removeSelection();
      else if (arrow) {
        const step = event.shiftKey ? 20 : 2;
        // 按住不放算同一步
        if (!event.repeat) nudges.current += 1;
        const [x, y] = [arrow[0] * step, arrow[1] * step];
        const moved = translate(selection, picked, x, y, image);
        onChange(replaceLights(lights, moved), `nudge-${nudges.current}`);
      } else return;
      event.preventDefault();
    }
    window.addEventListener('pointermove', track);
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener('pointermove', track);
      window.removeEventListener('keydown', shortcut);
    };
  });

  return (
    <div className="light-canvas">
      <LightCanvasToolbar
        mode={mode}
        onModeChange={changeMode}
        transform={transform}
      />
      <LightingPlan
        image={image}
        ref={svg}
        aria-label={`${pageName} 照明編輯圖面`}
        onPointerDown={beginMarquee}
      >
        {lights.map((light) => (
          <g
            key={light.id}
            className="lighting-preview__circuit light-editable"
            data-previewed={light.switchId === activeSwitchId}
            data-selected={marked.includes(light.id)}
            data-highlighted={isHighlighted(light)}
            tabIndex={0}
            role="button"
            aria-pressed={marked.includes(light.id)}
            aria-label={`${light.name} ${light.id}，方向鍵移動`}
            onPointerDown={(event) => dragLight(event, light)}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible'))
                onSelect([light.id]);
            }}
          >
            <LightShape light={light} />
          </g>
        ))}
        {selected && !box && (
          <AreaHandles
            light={selected}
            mode={mode}
            picked={picked}
            onPick={(event, keys, base) =>
              pickAndDrag(event, selected, keys, base)
            }
            onFocusPick={(keys) => setPicked(selected.id, keys)}
            onRemove={(keys) => removePicked(selected, keys)}
          />
        )}
        {transform?.axis && (
          <AxisGuide
            axis={transform.axis}
            size={image}
            center={selectionCenter(transform.base, transform.keys)}
          />
        )}
        {selection.length > 0 && !box && transform?.kind !== 'grab' && (
          <AxisGizmo
            center={selectionCenter(selection, picked)}
            onStart={(event, axis) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              start('drag', selection, picked, event, { axis });
            }}
          />
        )}
        {box && (
          <rect
            className="light-marquee"
            x={box.left}
            y={box.top}
            width={box.right - box.left}
            height={box.bottom - box.top}
          />
        )}
      </LightingPlan>
    </div>
  );
}
