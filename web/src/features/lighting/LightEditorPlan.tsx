import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { FloorPlanImage } from '../../shared/floor-plan/FloorPlan';
import {
  alongAxis,
  removeVertices,
  ringKeys,
  ringsOf,
  selectionCenter,
  type AreaLight,
  type Light,
  type VertexKey,
} from './lighting';
import { LightingPlan, LightShape } from './LightingPlan';
import {
  AreaHandles,
  AxisGizmo,
  AxisGuide,
  type EditMode,
} from './LightHandles';
import { translate, useLightTransform } from './use-light-transform';

const modes = [
  { mode: 'vertex', label: '點', code: 'Digit1' },
  { mode: 'edge', label: '線', code: 'Digit2' },
  { mode: 'face', label: '面', code: 'Digit3' },
] as const;

const shortcuts = [
  ['G', '移動'],
  ['X／Y', '鎖定軸向'],
  ['Shift', '多選'],
  ['A', '全選'],
  ['Delete', '刪除'],
] as const;

const arrows: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const isTyping = (target: EventTarget | null) =>
  target instanceof Element && target.closest('input, select, textarea');

/** 照明編輯圖面：點、線、面模式選取，拖曳或按 G 移動，可鎖定 X、Y 軸。 */
export function LightEditorPlan({
  floorName,
  image,
  lights,
  selectedId,
  activeSwitchId,
  isHighlighted,
  onSelect,
  onChange,
}: {
  floorName: string;
  image: FloorPlanImage;
  lights: readonly Light[];
  selectedId?: string;
  /** 以藍框標示此開關控制的所有燈具 */
  activeSwitchId?: string;
  /** 滑鼠在側邊清單指到的燈具，或所指開關控制的燈具 */
  isHighlighted: (light: Light) => boolean;
  onSelect: (id: string | undefined) => void;
  onChange: (light: Light) => void;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const pointer = useRef({ clientX: 0, clientY: 0 });
  const [mode, setMode] = useState<EditMode>('vertex');
  const [pick, setPick] = useState<{
    id: string;
    keys: readonly VertexKey[];
  }>();
  const { transform, start } = useLightTransform({
    svg,
    size: image,
    onChange,
  });
  const selected = lights.find(({ id }) => id === selectedId);
  const existing =
    selected?.kind === 'area'
      ? ringsOf(selected).flatMap((_, ring) => ringKeys(selected, ring))
      : [];
  const picked =
    pick && pick.id === selectedId
      ? pick.keys.filter((key) => existing.includes(key))
      : [];
  const setPicked = (id: string, keys: readonly VertexKey[]) =>
    setPick({ id, keys });

  function changeMode(next: EditMode) {
    setMode(next);
    setPick(undefined);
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
    start('drag', light, next, event, { base });
  }

  function removePicked(light: AreaLight, keys: readonly VertexKey[]) {
    const next = removeVertices(light, keys);
    if (next.points === light.points && next.holes === light.holes) return;
    onChange(next);
    setPick(undefined);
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
      const nextMode = modes.find(({ code }) => code === event.code);
      const arrow = arrows[event.code];
      if (nextMode) changeMode(nextMode.mode);
      else if (!selected) return;
      else if (event.code === 'KeyG')
        start('grab', selected, picked, pointer.current);
      else if (event.code === 'KeyA') setPicked(selected.id, existing);
      else if (event.code === 'Escape') {
        if (picked.length) setPick(undefined);
        else onSelect(undefined);
      } else if (event.code === 'Delete') {
        if (selected.kind === 'area') removePicked(selected, picked);
      } else if (arrow) {
        const step = event.shiftKey ? 20 : 2;
        onChange(
          translate(selected, picked, arrow[0] * step, arrow[1] * step, image),
        );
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

  const [dx, dy] = transform
    ? alongAxis(transform.offset.x, transform.offset.y, transform.axis)
    : [0, 0];

  return (
    <div className="light-canvas">
      <div className="light-canvas__toolbar">
        <div role="group" aria-label="編輯模式">
          {modes.map(({ mode: value, label }, index) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => changeMode(value)}
            >
              {label} <kbd>{index + 1}</kbd>
            </button>
          ))}
        </div>
        <p aria-live="polite">
          {transform && (transform.moved || transform.kind === 'grab') ? (
            <>
              <strong>
                {transform.axis
                  ? `沿 ${transform.axis.toUpperCase()} 軸移動`
                  : '移動中'}
                ：X {Math.round(dx)}、Y {Math.round(-dy)}
              </strong>
              <span>X／Y 鎖定軸向</span>
              <span>Esc 取消</span>
            </>
          ) : (
            shortcuts.map(([key, label]) => (
              <span key={key}>
                <kbd>{key}</kbd> {label}
              </span>
            ))
          )}
        </p>
      </div>
      <LightingPlan
        image={image}
        ref={svg}
        aria-label={`${floorName} 照明編輯圖面`}
        onPointerDown={() => onSelect(undefined)}
      >
        {lights.map((light) => (
          <g
            key={light.id}
            className="lighting-preview__circuit light-editable"
            data-previewed={light.switchId === activeSwitchId}
            data-selected={light.id === selectedId}
            data-highlighted={isHighlighted(light)}
            tabIndex={0}
            role="button"
            aria-pressed={light.id === selectedId}
            aria-label={`${light.name} ${light.id}，方向鍵移動`}
            onPointerDown={(event) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              onSelect(light.id);
              setPick(undefined);
              start('drag', light, [], event);
            }}
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible'))
                onSelect(light.id);
            }}
          >
            <LightShape light={light} />
          </g>
        ))}
        {selected?.kind === 'area' && (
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
        {selected && transform?.axis && (
          <AxisGuide
            axis={transform.axis}
            size={image}
            center={selectionCenter(transform.base, transform.keys)}
          />
        )}
        {selected && transform?.kind !== 'grab' && (
          <AxisGizmo
            center={selectionCenter(selected, picked)}
            onStart={(event, axis) => {
              if (event.button !== 0) return;
              event.stopPropagation();
              start('drag', selected, picked, event, { axis });
            }}
          />
        )}
      </LightingPlan>
    </div>
  );
}
