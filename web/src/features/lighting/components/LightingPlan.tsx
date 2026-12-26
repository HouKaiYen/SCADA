import {
  useId,
  type ComponentProps,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { FloorPlanImage } from '@/shared/floor-plan';
import {
  labelPosition,
  pointLightRadius,
  ringsOf,
  type AreaLight,
  type Light,
  type Ring,
} from '../model/lighting';
import './lighting-circuit-preview.css';
import './lighting.css';

const pointsText = (ring: Ring) =>
  ring.map(({ x, y }) => `${x},${y}`).join(' ');

/** 中空區域：以遮罩挖空，空洞超出外框或彼此重疊時仍正確；空洞內可點到其他燈具。 */
function HollowArea({ light }: { light: AreaLight }) {
  const maskId = useId();
  const [outer, ...holes] = ringsOf(light).map(pointsText);
  const cut = { stroke: 'none', fillOpacity: 1 };
  return (
    <>
      <mask id={maskId}>
        <polygon points={outer} style={{ ...cut, fill: 'white' }} />
        {holes.map((hole, index) => (
          <polygon
            key={index}
            points={hole}
            style={{ ...cut, fill: 'black' }}
          />
        ))}
      </mask>
      <polygon
        points={outer}
        mask={`url(#${maskId})`}
        style={{ stroke: 'none', pointerEvents: 'none' }}
      />
      <path
        d={[outer, ...holes].map((ring) => `M${ring}Z`).join('')}
        fill="transparent"
        fillRule="evenodd"
      />
      {[outer, ...holes].map((ring, index) => (
        <polygon
          key={index}
          points={ring}
          style={{ fill: 'none', pointerEvents: 'none' }}
        />
      ))}
    </>
  );
}

export function LightShape({ light }: { light: Light }) {
  const label = labelPosition(light);
  return (
    <>
      {light.kind === 'area' ? (
        light.holes?.length ? (
          <HollowArea light={light} />
        ) : (
          <polygon points={pointsText(light.points)} />
        )
      ) : (
        <circle cx={light.x} cy={light.y} r={pointLightRadius} />
      )}
      <text x={label.x} y={label.y} textAnchor="middle">
        {light.id}
      </text>
    </>
  );
}

/** 平面圖底圖；監控與編輯共用，燈具由 children 繪製。 */
export function LightingPlan({
  image,
  children,
  ...props
}: { image: FloorPlanImage; children: ReactNode } & ComponentProps<'svg'>) {
  return (
    <svg
      {...props}
      className="lighting-plan"
      style={{ '--plan-ratio': image.width / image.height } as CSSProperties}
      viewBox={`0 0 ${image.width} ${image.height}`}
    >
      <image href={image.src} width={image.width} height={image.height} />
      {children}
    </svg>
  );
}

export function LightingLegend() {
  return (
    <p className="lighting-preview__legend">
      <span aria-hidden="true">▰</span> 區域照明{' '}
      <span aria-hidden="true">●</span> 點燈
      <span className="lighting-preview__legend-lit" aria-hidden="true" />{' '}
      已開啟
      <span
        className="lighting-preview__legend-range"
        aria-hidden="true"
      />{' '}
      控制範圍
    </p>
  );
}
