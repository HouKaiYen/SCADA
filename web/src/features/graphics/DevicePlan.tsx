import type { ComponentProps, ReactNode } from 'react';
import { DeviceCard } from '../../shared/floor-plan/DeviceCard';
import {
  FloorPlan,
  type FloorPlanImage,
} from '../../shared/floor-plan/FloorPlan';

/** 平面圖上的設備；頁面沒有平面圖時改列出設備卡片，仍可查看與控制。 */
export function DevicePlan({
  image,
  notice,
  ...props
}: Omit<ComponentProps<typeof FloorPlan>, 'image'> & {
  image?: FloorPlanImage;
  /** 沒有平面圖的說明 */
  notice?: ReactNode;
}) {
  if (image) return <FloorPlan image={image} {...props} />;
  const { devices, onAcknowledge } = props;
  return (
    <div className="plan-missing">
      {notice}
      <div className="plan-missing__cards">
        {devices.map((device) => (
          <article key={device.id} className="panel" aria-label={device.label}>
            <DeviceCard
              device={device}
              onAcknowledge={
                onAcknowledge && ((point) => onAcknowledge(device, point))
              }
            />
          </article>
        ))}
      </div>
    </div>
  );
}
