import {
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import type { MarkerPosition } from '../../shared/floor-plan/marker-position';
import {
  bearingTo,
  coveragePath,
  pointAt,
  snapAngle,
  viewAngle,
  viewLimits,
  type Camera,
  type CameraView,
} from './cameras';

type Drag = {
  pointerId: number;
  original: CameraView;
  view: (angle: number, coarse: boolean) => CameraView;
};

/** 選取攝影機的朝向與視角控制：拖曳扇形或前端圓點轉向，拖曳兩側圓點調整視角。 */
export function CameraViewHandles({
  svg,
  camera,
  center,
  range,
  onChange,
}: {
  svg: RefObject<SVGSVGElement | null>;
  camera: Camera;
  center: MarkerPosition;
  range: number;
  onChange: (view: CameraView) => void;
}) {
  const [drag, setDrag] = useState<Drag>();
  const { bearing, fieldOfView } = camera;
  const view = { bearing, fieldOfView };

  function angleAt(event: PointerEvent) {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return undefined;
    return bearingTo(
      center,
      new DOMPoint(event.clientX, event.clientY).matrixTransform(
        matrix.inverse(),
      ),
    );
  }

  function handle(
    makeView: (grabbed: number) => Drag['view'],
    step: (amount: number) => CameraView,
  ) {
    return {
      tabIndex: 0,
      onPointerDown(event: PointerEvent<SVGElement>) {
        const grabbed = angleAt(event);
        if (event.button !== 0 || grabbed === undefined) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag({
          pointerId: event.pointerId,
          original: view,
          view: makeView(grabbed),
        });
      },
      onPointerMove(event: PointerEvent) {
        const angle = angleAt(event);
        if (drag?.pointerId !== event.pointerId || angle === undefined) return;
        onChange(drag.view(angle, event.shiftKey));
      },
      onPointerUp() {
        setDrag(undefined);
      },
      onPointerCancel: cancel,
      onKeyDown(event: KeyboardEvent) {
        const direction =
          event.key === 'ArrowRight' || event.key === 'ArrowUp'
            ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
              ? -1
              : 0;
        if (event.key === 'Escape') cancel();
        if (!direction) return;
        event.preventDefault();
        onChange(step(direction * (event.shiftKey ? 15 : 1)));
      },
    };
  }
  function cancel() {
    if (drag) onChange(drag.original);
    setDrag(undefined);
  }

  const turn = (amount: number) => ({
    ...view,
    bearing: snapAngle(bearing + amount, false),
  });
  const widen = (amount: number) => ({
    ...view,
    fieldOfView: Math.min(
      viewLimits.max,
      Math.max(viewLimits.min, fieldOfView + amount),
    ),
  });
  const rotate = handle(
    // 抓住扇形任一處轉動，不會跳到滑鼠方向
    (grabbed) => (angle, coarse) => ({
      ...view,
      bearing: snapAngle(bearing + angle - grabbed, coarse),
    }),
    turn,
  );
  const aim = handle(
    () => (angle, coarse) => ({ ...view, bearing: snapAngle(angle, coarse) }),
    turn,
  );
  const open = handle(
    () => (angle, coarse) => ({
      ...view,
      fieldOfView: viewAngle(bearing, angle, coarse),
    }),
    widen,
  );
  const tip = pointAt(center, range, bearing);

  return (
    <g className="camera-handles">
      <path
        className="camera-handles__sector"
        d={coveragePath(center, range, camera)}
        {...rotate}
        tabIndex={-1}
      />
      {[-1, 1].map((side) => {
        const edge = pointAt(center, range, bearing + (side * fieldOfView) / 2);
        return (
          <circle
            key={side}
            className="camera-handles__edge"
            cx={edge.x}
            cy={edge.y}
            r="15"
            role="slider"
            aria-label={`${camera.name}水平視角`}
            aria-valuemin={viewLimits.min}
            aria-valuemax={viewLimits.max}
            aria-valuenow={fieldOfView}
            {...open}
          />
        );
      })}
      <circle
        className="camera-handles__aim"
        cx={tip.x}
        cy={tip.y}
        r="20"
        role="slider"
        aria-label={`${camera.name}朝向`}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={bearing}
        {...aim}
      />
      <text
        x={pointAt(center, range + 52, bearing).x}
        y={pointAt(center, range + 52, bearing).y + 9}
        textAnchor="middle"
      >
        {bearing}°
      </text>
    </g>
  );
}
