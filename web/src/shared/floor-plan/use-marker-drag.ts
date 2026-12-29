import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { moveMarker, type MarkerPosition } from './marker-position';

/** 移動未超過此距離視為點選 */
const dragThreshold = 4;

const arrows: Partial<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

type Drag = {
  id: string;
  pointerId: number;
  clientX: number;
  clientY: number;
  start: MarkerPosition;
  moved: boolean;
};

/** 標記的拖曳與方向鍵微調；未提供 onMove 時不啟用。 */
export function useMarkerDrag<
  T extends MarkerPosition & { readonly id: string },
>({
  plan,
  markerSize,
  onMove,
}: {
  plan: RefObject<HTMLDivElement | null>;
  markerSize: number;
  onMove?: (device: T, position: MarkerPosition) => void;
}) {
  const drag = useRef<Drag | undefined>(undefined);
  const suppressClick = useRef(false);
  const [draggingId, setDraggingId] = useState<string>();

  function handlers(device: T) {
    if (!onMove) return {};
    const move = (start: MarkerPosition, dx: number, dy: number) => {
      const element = plan.current;
      if (!element) return;
      const size = { width: element.clientWidth, height: element.clientHeight };
      onMove(device, moveMarker(start, { dx, dy }, size, markerSize));
    };
    const finish = () => {
      drag.current = undefined;
      setDraggingId(undefined);
    };
    const cancel = () => {
      if (drag.current?.moved) onMove(device, drag.current.start);
      finish();
    };
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.button !== 0 || drag.current) return;
        suppressClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          id: device.id,
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          start: { x: device.x, y: device.y },
          moved: false,
        };
      },
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        const current = drag.current;
        if (current?.pointerId !== event.pointerId) return;
        const dx = event.clientX - current.clientX;
        const dy = event.clientY - current.clientY;
        if (!current.moved) {
          if (Math.hypot(dx, dy) < dragThreshold) return;
          current.moved = true;
          suppressClick.current = true;
          setDraggingId(current.id);
        }
        move(current.start, dx, dy);
      },
      onPointerUp(event: PointerEvent<HTMLButtonElement>) {
        if (drag.current?.pointerId === event.pointerId) finish();
      },
      onPointerCancel(event: PointerEvent<HTMLButtonElement>) {
        if (drag.current?.pointerId === event.pointerId) cancel();
      },
      onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
        if (event.key === 'Escape' && drag.current) {
          cancel();
          return;
        }
        const arrow = arrows[event.key];
        if (!arrow || drag.current) return;
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        move({ x: device.x, y: device.y }, arrow[0] * step, arrow[1] * step);
      },
    };
  }

  /** 拖曳放開後瀏覽器仍會送出 click，此次點選不應開啟卡片。 */
  function consumeClick(event: MouseEvent) {
    const suppressed = suppressClick.current && event.detail !== 0;
    suppressClick.current = false;
    return suppressed;
  }

  return { draggingId, handlers, consumeClick };
}
