import {
  DeviceCard,
  summarizeDevice,
  type FloorDevice,
  type FloorPoint,
} from '@/shared/floor-plan';
import {
  useEquipmentData,
  isPinned,
  pointsOf,
  type PointLinks,
} from '@/features/equipment';
import { useMonitoredDevices } from '../hooks/use-monitored-devices';

type CardActions = {
  /** 指到卡片時在圖面標出設備 */
  onHighlight?: (id: string | undefined) => void;
  /** 沒有確認權限時不提供 */
  onAcknowledge?: (device: FloorDevice, point: FloorPoint) => void;
};

/** 只有數值、沒有控制的感測設備，例如溫濕度。 */
const isSensor = ({ controls, points }: FloorDevice) =>
  !controls &&
  points.length > 0 &&
  points.every(({ display }) => display === 'value');

/** 常駐在側邊的設備卡片；感測設備以大字呈現。 */
function PinnedCard({
  device,
  onHighlight,
  onAcknowledge,
}: CardActions & { device: FloorDevice }) {
  return (
    <article
      className="panel pinned-card"
      aria-label={device.label}
      data-alarm={summarizeDevice(device).frame}
      data-readings={isSensor(device) || undefined}
      onPointerEnter={() => onHighlight?.(device.id)}
      onPointerLeave={() => onHighlight?.(undefined)}
      onFocus={() => onHighlight?.(device.id)}
      onBlur={() => onHighlight?.(undefined)}
    >
      <DeviceCard
        device={device}
        onAcknowledge={
          onAcknowledge && ((point) => onAcknowledge(device, point))
        }
      />
      {!device.points.length && !device.controls && <p>尚未綁定點位。</p>}
    </article>
  );
}

/** 側邊的常駐卡片：最常查看的感測讀值在上，可控制的設備在下。 */
export function PinnedCards({
  devices,
  ...actions
}: CardActions & { devices: readonly FloorDevice[] }) {
  return [
    ...devices.filter(isSensor),
    ...devices.filter((device) => !isSensor(device)),
  ].map((device) => (
    <PinnedCard key={device.id} device={device} {...actions} />
  ));
}

/** 圖面另有專用內容的子系統（監視），只在側邊加上常駐設備。 */
export function PinnedEquipment({
  subsystemId,
  pageId,
  controlSummary,
}: {
  subsystemId: string;
  pageId: string;
  controlSummary: PointLinks['controlSummary'];
}) {
  const data = useEquipmentData();
  const equipment = data.equipment.filter(
    (item) =>
      item.subsystemId === subsystemId &&
      item.pageId === pageId &&
      isPinned(item),
  );
  const { deviceOf, acknowledge, controlNotice } = useMonitoredDevices(data, {
    shown: equipment.flatMap(({ id }) => pointsOf(data.points, id)),
    controlSummary,
  });
  return (
    <>
      {controlNotice}
      <PinnedCards
        devices={equipment.map((item) => deviceOf(item))}
        onAcknowledge={acknowledge}
      />
    </>
  );
}
