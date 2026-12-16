import { useEffect, useState, type RefObject } from 'react';
import {
  alongAxis,
  moveLight,
  moveVertices,
  type Axis,
  type Light,
  type PlanSize,
  type Position,
  type VertexKey,
} from '../model/lighting';

/** 移動未超過此距離（畫面像素）視為點選 */
const dragThreshold = 3;

type Client = { readonly clientX: number; readonly clientY: number };
export type Transform = {
  /** drag：按住拖曳，放開完成；grab：按 G 後跟著指標移動，點擊完成 */
  readonly kind: 'drag' | 'grab';
  /** 取消時還原 */
  readonly original: Light;
  /** 套用位移的起始形狀，新增角點時與 original 不同 */
  readonly base: Light;
  /** 移動的角點；空白為整盞燈 */
  readonly keys: readonly VertexKey[];
  readonly from: Client;
  readonly axis?: Axis;
  readonly moved: boolean;
  /** 圖面座標的位移，尚未套用軸向 */
  readonly offset: Position;
};

export function translate(
  light: Light,
  keys: readonly VertexKey[],
  dx: number,
  dy: number,
  size: PlanSize,
): Light {
  return light.kind === 'area' && keys.length
    ? moveVertices(light, keys, dx, dy, size)
    : moveLight(light, dx, dy, size);
}

/** Blender 式的移動：進行中按 X／Y 鎖定軸向，再按一次解除，Esc 或右鍵取消。 */
export function useLightTransform({
  svg,
  size,
  onChange,
}: {
  svg: RefObject<SVGSVGElement | null>;
  size: PlanSize;
  onChange: (light: Light) => void;
}) {
  const [transform, setTransform] = useState<Transform>();

  function apply(next: Transform) {
    setTransform(next);
    if (next.moved)
      onChange(
        translate(
          next.base,
          next.keys,
          ...alongAxis(next.offset.x, next.offset.y, next.axis),
          size,
        ),
      );
  }

  function cancel() {
    if (transform?.moved) onChange(transform.original);
    setTransform(undefined);
  }

  // 每次繪製後重新註冊，讓監聽使用最新的狀態
  useEffect(() => {
    if (!transform) return;
    function move(event: PointerEvent) {
      const matrix = svg.current?.getScreenCTM();
      if (!transform || !matrix) return;
      const x = event.clientX - transform.from.clientX;
      const y = event.clientY - transform.from.clientY;
      const moved = transform.moved || Math.hypot(x, y) >= dragThreshold;
      if (moved)
        apply({
          ...transform,
          moved,
          offset: { x: x / matrix.a, y: y / matrix.d },
        });
    }
    function up() {
      if (transform?.kind === 'drag') setTransform(undefined);
    }
    function down(event: PointerEvent) {
      if (transform?.kind !== 'grab') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) setTransform(undefined);
      else cancel();
    }
    function menu(event: MouseEvent) {
      event.preventDefault();
    }
    function key(event: KeyboardEvent) {
      if (!transform) return;
      // 以實體鍵位判斷，中文輸入法開啟時也能使用
      const axis =
        event.code === 'KeyX' ? 'x' : event.code === 'KeyY' ? 'y' : undefined;
      if (axis)
        apply({
          ...transform,
          axis: transform.axis === axis ? undefined : axis,
        });
      else if (event.code === 'Escape') cancel();
      else if (event.code === 'Enter') setTransform(undefined);
      event.preventDefault();
      event.stopPropagation();
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('contextmenu', menu);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('contextmenu', menu);
      window.removeEventListener('keydown', key, true);
    };
  });

  function start(
    kind: Transform['kind'],
    original: Light,
    keys: readonly VertexKey[],
    from: Client,
    { axis, base = original }: { axis?: Axis; base?: Light } = {},
  ) {
    setTransform({
      kind,
      original,
      base,
      keys,
      from: { clientX: from.clientX, clientY: from.clientY },
      axis,
      moved: false,
      offset: { x: 0, y: 0 },
    });
  }

  return { transform, start };
}
