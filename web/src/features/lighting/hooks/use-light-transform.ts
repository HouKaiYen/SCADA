import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  alongAxis,
  moveLights,
  moveVertices,
  replaceLights,
  type Axis,
  type Light,
  type PlanSize,
  type Position,
  type VertexKey,
} from '../model/lighting';

/** 移動未超過此距離（畫面像素）視為點選 */
export const dragThreshold = 3;

export type Client = { readonly clientX: number; readonly clientY: number };
export type Transform = {
  /** drag：按住拖曳，放開完成；grab：按 G 後跟著指標移動，點擊完成 */
  readonly kind: 'drag' | 'grab';
  /** 移動前的全部燈具；取消時還原 */
  readonly before: readonly Light[];
  /** 移動的燈具套用位移前的形狀，新增角點時與 before 不同 */
  readonly base: readonly Light[];
  /** 移動的角點，只用於單一區域；空白為整個燈具 */
  readonly keys: readonly VertexKey[];
  readonly from: Client;
  readonly axis?: Axis;
  readonly moved: boolean;
  /** 圖面座標的位移，尚未套用軸向 */
  readonly offset: Position;
  /** 放開時沒有移動，視為點選 */
  readonly onClick?: () => void;
};

export function translate(
  lights: readonly Light[],
  keys: readonly VertexKey[],
  dx: number,
  dy: number,
  size: PlanSize,
): Light[] {
  const [light] = lights;
  return light?.kind === 'area' && keys.length
    ? [moveVertices(light, keys, dx, dy, size)]
    : moveLights(lights, dx, dy, size);
}

/** Blender 式的移動：進行中按 X／Y 鎖定軸向，再按一次解除，Esc 或右鍵取消。 */
export function useLightTransform({
  svg,
  size,
  lights,
  onPreview,
  onMoved,
}: {
  svg: RefObject<SVGSVGElement | null>;
  size: PlanSize;
  lights: readonly Light[];
  /** 移動中與取消時的內容 */
  onPreview: (lights: readonly Light[]) => void;
  /** 完成移動；before 為移動前的內容 */
  onMoved: (before: readonly Light[]) => void;
}) {
  const [transform, setTransform] = useState<Transform>();
  // 移動後立刻放開時畫面可能還沒重繪，完成與取消以此為準
  const latest = useRef<Transform>(undefined);

  function update(next: Transform | undefined) {
    latest.current = next;
    setTransform(next);
  }

  function apply(next: Transform) {
    update(next);
    if (next.moved)
      onPreview(
        replaceLights(
          next.before,
          translate(
            next.base,
            next.keys,
            ...alongAxis(next.offset.x, next.offset.y, next.axis),
            size,
          ),
        ),
      );
  }

  function cancel() {
    const ended = latest.current;
    update(undefined);
    if (ended?.moved) onPreview(ended.before);
  }

  function finish() {
    const ended = latest.current;
    update(undefined);
    if (ended?.moved) onMoved(ended.before);
    else ended?.onClick?.();
  }

  // 每次繪製後重新註冊，讓監聽使用最新的狀態
  useEffect(() => {
    if (!transform) return;
    function move(event: PointerEvent) {
      const matrix = svg.current?.getScreenCTM();
      const current = latest.current;
      if (!current || !matrix) return;
      const x = event.clientX - current.from.clientX;
      const y = event.clientY - current.from.clientY;
      const moved = current.moved || Math.hypot(x, y) >= dragThreshold;
      if (moved)
        apply({
          ...current,
          moved,
          offset: { x: x / matrix.a, y: y / matrix.d },
        });
    }
    function up() {
      if (transform?.kind === 'drag') finish();
    }
    function down(event: PointerEvent) {
      if (transform?.kind !== 'grab') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.button === 0) finish();
      else cancel();
    }
    function menu(event: MouseEvent) {
      event.preventDefault();
    }
    function key(event: KeyboardEvent) {
      const current = latest.current;
      if (!current) return;
      // 以實體鍵位判斷，中文輸入法開啟時也能使用
      const axis =
        event.code === 'KeyX' ? 'x' : event.code === 'KeyY' ? 'y' : undefined;
      if (axis)
        apply({
          ...current,
          axis: current.axis === axis ? undefined : axis,
        });
      else if (event.code === 'Escape') cancel();
      else if (event.code === 'Enter') finish();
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
    base: readonly Light[],
    keys: readonly VertexKey[],
    from: Client,
    { axis, onClick }: Pick<Transform, 'axis' | 'onClick'> = {},
  ) {
    update({
      kind,
      before: lights,
      base,
      onClick,
      keys,
      from: { clientX: from.clientX, clientY: from.clientY },
      axis,
      moved: false,
      offset: { x: 0, y: 0 },
    });
  }

  return { transform, start };
}
