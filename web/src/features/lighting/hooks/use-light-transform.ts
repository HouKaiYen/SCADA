import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Picks } from '../model/light-selection';
import {
  applyGesture,
  picksCenter,
  type Operation,
} from '../model/light-transform';
import type { Axis, Light, PlanSize, Position } from '../model/lighting';

/** 移動未超過此距離（畫面像素）視為點選 */
export const dragThreshold = 3;

export type Client = { readonly clientX: number; readonly clientY: number };
export type Transform = {
  readonly operation: Operation;
  /** drag：按住拖曳，放開完成；grab：由按鍵開始並跟著指標，點擊或 Enter 完成 */
  readonly kind: 'drag' | 'grab';
  /** 開始前的全部燈具；取消時還原 */
  readonly before: readonly Light[];
  /** 套用變形的起始內容，新增角點或複製時與 before 不同 */
  readonly base: readonly Light[];
  readonly picks: Picks;
  readonly center: Position;
  readonly from: Position;
  readonly at: Position;
  readonly axis?: Axis;
  readonly typed: string;
  readonly moved: boolean;
  /** 放開時沒有移動，視為點選 */
  readonly onClick?: () => void;
  readonly onCancel?: () => void;
};

/** 畫面像素換成圖面座標。 */
export function planPosition(
  svg: SVGSVGElement | null,
  { clientX, clientY }: Client,
): Position {
  const matrix = svg?.getScreenCTM();
  return matrix
    ? { x: (clientX - matrix.e) / matrix.a, y: (clientY - matrix.f) / matrix.d }
    : { x: 0, y: 0 };
}

const typedKeys: Partial<Record<string, string>> = {
  Minus: '-',
  NumpadSubtract: '-',
  Period: '.',
  NumpadDecimal: '.',
};

/** 變形中按下的數值鍵；以實體鍵位判斷，中文輸入法開啟時也能使用。 */
function typeInto(typed: string, code: string): string | undefined {
  if (code === 'Backspace') return typed.slice(0, -1);
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)?.[1];
  const text = digit ?? typedKeys[code];
  if (text === undefined) return undefined;
  if (text === '-') return typed.startsWith('-') ? typed.slice(1) : `-${typed}`;
  return text === '.' && typed.includes('.') ? typed : typed + text;
}

/** Blender 式的變形：進行中按 X／Y 鎖定軸向，可直接輸入數值，Esc 或右鍵取消。 */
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
  /** 變形中與取消時的內容 */
  onPreview: (lights: readonly Light[]) => void;
  /** 完成變形；before 為開始前的內容 */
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
    if (!next.moved) return;
    const changed = applyGesture(next.base, next.picks, next, size);
    if (changed) onPreview(changed);
  }

  function cancel() {
    const ended = latest.current;
    update(undefined);
    if (ended?.moved) onPreview(ended.before);
    ended?.onCancel?.();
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
      const current = latest.current;
      if (!current) return;
      const at = planPosition(svg.current, event);
      const scale = svg.current?.getScreenCTM()?.a ?? 1;
      const { from } = current;
      const moved =
        current.moved ||
        Math.hypot(at.x - from.x, at.y - from.y) * scale >= dragThreshold;
      if (moved) apply({ ...current, moved, at });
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
      const typed = typeInto(current.typed, event.code);
      const axis =
        event.code === 'KeyX' ? 'x' : event.code === 'KeyY' ? 'y' : undefined;
      if (axis)
        apply({
          ...current,
          axis: current.axis === axis ? undefined : axis,
        });
      else if (typed !== undefined) apply({ ...current, typed, moved: true });
      else if (event.code === 'Escape') cancel();
      else if (event.code === 'Enter' || event.code === 'NumpadEnter') finish();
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
    picks: Picks,
    pointer: Client,
    {
      operation = 'move',
      base = lights,
      moved = false,
      ...rest
    }: Partial<
      Pick<
        Transform,
        'operation' | 'base' | 'moved' | 'axis' | 'onClick' | 'onCancel'
      >
    > = {},
  ) {
    const from = planPosition(svg.current, pointer);
    update({
      kind,
      operation,
      before: lights,
      base,
      picks,
      center: picksCenter(base, picks),
      from,
      at: from,
      typed: '',
      moved,
      ...rest,
    });
  }

  return { transform, start };
}
