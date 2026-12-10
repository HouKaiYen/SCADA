import type { PointerEvent } from 'react';
import {
  addVertex,
  edgeKeys,
  midpoint,
  planSize,
  ringKeys,
  ringsOf,
  type AreaLight,
  type Axis,
  type Position,
  type VertexKey,
} from './lighting';

export type EditMode = 'vertex' | 'edge' | 'face';

type PickHandler = (
  event: PointerEvent,
  keys: readonly VertexKey[],
  base?: AreaLight,
) => void;

/** 依模式顯示可選取的點、線或面。 */
export function AreaHandles({
  light,
  mode,
  picked,
  onPick,
  onFocusPick,
  onRemove,
}: {
  light: AreaLight;
  mode: EditMode;
  picked: readonly VertexKey[];
  /** base 為插入新角點後的形狀 */
  onPick: PickHandler;
  onFocusPick: (keys: readonly VertexKey[]) => void;
  onRemove: (keys: readonly VertexKey[]) => void;
}) {
  const isPicked = (keys: readonly VertexKey[]) =>
    keys.every((key) => picked.includes(key));
  const element = (keys: readonly VertexKey[], label: string) => ({
    tabIndex: 0,
    role: 'button',
    'aria-label': label,
    'aria-pressed': isPicked(keys),
    onPointerDown: (event: PointerEvent) => onPick(event, keys),
    onFocus: (event: { currentTarget: Element }) => {
      if (event.currentTarget.matches(':focus-visible')) onFocusPick(keys);
    },
  });

  return (
    <g className="light-handles">
      {ringsOf(light).map((points, ring) => {
        const name = ring === 0 ? light.name : `${light.name}挖空 ${ring}`;
        if (mode === 'face')
          return (
            <polygon
              key={ring}
              className="light-handles__face"
              points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
              {...element(
                // 外框連同空洞一起移動
                ring === 0
                  ? ringsOf(light).flatMap((_, order) => ringKeys(light, order))
                  : ringKeys(light, ring),
                `${name}面`,
              )}
            />
          );
        return points.map(({ x, y }, index) => {
          const key: VertexKey = `${ring}:${index}`;
          const next = points[(index + 1) % points.length];
          const middle = midpoint(points, index);
          if (mode === 'edge')
            return (
              <line
                key={key}
                className="light-handles__edge"
                x1={x}
                y1={y}
                x2={next.x}
                y2={next.y}
                {...element(
                  edgeKeys(light, ring, index),
                  `${name}線 ${index + 1}`,
                )}
              />
            );
          return (
            <g key={key}>
              <g
                className="light-handles__add"
                onPointerDown={(event) =>
                  onPick(
                    event,
                    [`${ring}:${index + 1}`],
                    addVertex(light, index, ring),
                  )
                }
              >
                <circle cx={middle.x} cy={middle.y} r="10" />
                <path
                  d={`M${middle.x - 5} ${middle.y}h10M${middle.x} ${middle.y - 5}v10`}
                />
              </g>
              <circle
                className="light-handles__vertex"
                cx={x}
                cy={y}
                r="12"
                {...element([key], `${name}點 ${index + 1}`)}
                onDoubleClick={() => onRemove([key])}
              />
            </g>
          );
        });
      })}
    </g>
  );
}

/** 紅色 X、綠色 Y 箭頭；拖曳即沿該軸移動。 */
export function AxisGizmo({
  center: { x, y },
  onStart,
}: {
  center: Position;
  onStart: (event: PointerEvent, axis: Axis) => void;
}) {
  return (
    <g className="light-gizmo">
      <g
        data-axis="x"
        aria-label="沿 X 軸移動"
        onPointerDown={(event) => onStart(event, 'x')}
      >
        <path className="light-gizmo__hit" d={`M${x + 18} ${y}h78`} />
        <path d={`M${x + 18} ${y}h56`} />
        <path className="light-gizmo__tip" d={`M${x + 96} ${y}l-24-11v22z`} />
      </g>
      <g
        data-axis="y"
        aria-label="沿 Y 軸移動"
        onPointerDown={(event) => onStart(event, 'y')}
      >
        <path className="light-gizmo__hit" d={`M${x} ${y - 18}v-78`} />
        <path d={`M${x} ${y - 18}v-56`} />
        <path className="light-gizmo__tip" d={`M${x} ${y - 96}l-11 24h22z`} />
      </g>
    </g>
  );
}

/** 鎖定軸向時橫跨圖面的參考線。 */
export function AxisGuide({
  axis,
  center: { x, y },
}: {
  axis: Axis;
  center: Position;
}) {
  return (
    <path
      className="light-guide"
      data-axis={axis}
      d={
        axis === 'x'
          ? `M0 ${y}H${planSize.width}`
          : `M${x} 0V${planSize.height}`
      }
    />
  );
}
