import { useState } from 'react';
import { summarizeDevice } from '@/shared/floor-plan/device-status';
import { StatusMarker } from '@/shared/ui/StatusMarker';
import { useMonitoredDevices } from '@/features/graphics/use-monitored-devices';
import { targetHref } from '@/features/io/alarm-target';
import { loadIo } from '@/features/io/io-store';
import { usePlanSrc } from '@/features/site/use-plan-src';
import {
  CameraFeed,
  CameraFeedDialog,
} from '@/features/surveillance/CameraFeed';
import type { Camera } from '@/features/surveillance/cameras';
import { siteInfo } from '@/features/io/point-shared';
import { locationOf } from './alarm-location';
import { LocationPlan } from './LocationPlan';
import '@/shared/ui/status-marker.css';
import '@/features/surveillance/surveillance.css';
import './alarm-location.css';

/**
 * 警報位置與攝影機：所在頁面的平面圖只標示發生警報的設備與列出的攝影機，
 * 旁邊列出照得到它的攝影機影像。以 ?point= 或 ?equipment= 開啟。
 */
export function AlarmLocationView() {
  const [data] = useState(loadIo);
  const query = new URLSearchParams(location.search);
  const point = data.points.find(({ id }) => id === query.get('point'));
  const equipment = data.equipment.find(
    ({ id }) => id === (point?.equipmentId ?? query.get('equipment')),
  );
  const monitored = useMonitoredDevices(data);
  const [enlarged, setEnlarged] = useState<Camera>();
  const place = equipment && locationOf(equipment, data);
  const src = usePlanSrc(place?.floor.plan);

  if (!equipment || !place)
    return <p className="panel">找不到這則警報的設備或所在頁面。</p>;
  const { floor, position, size, listed } = place;
  const site = siteInfo();
  const summary = summarizeDevice(monitored.deviceOf(equipment));
  const pageHref = targetHref(
    { kind: 'page', subsystemId: equipment.subsystemId, pageId: floor.id },
    {},
  );

  return (
    <div className="alarm-location">
      <header className="alarm-location__head">
        <h2>
          {equipment.name}
          {point && `／${point.pointName || '（未命名）'}`}
        </h2>
        <span className="hint">
          {site.subsystemName(equipment.subsystemId)}｜{floor.name}
        </span>
        <a href={pageHref}>前往 {floor.name} 圖控</a>
      </header>
      <div className="alarm-location__body">
        {src ? (
          <LocationPlan
            src={src}
            alt={`${floor.name} 平面圖`}
            size={size}
            position={position}
            cameras={listed}
            marker={
              <StatusMarker
                {...summary.icon}
                frame={summary.frame}
                badge={summary.badge}
              />
            }
          />
        ) : (
          <p className="panel">{floor.name} 沒有平面圖，以下只列出攝影機。</p>
        )}
        <section className="alarm-location__cameras" aria-label="攝影機影像">
          <h3>照得到的攝影機（{listed.length}）</h3>
          {listed.length === 0 && (
            <p>
              沒有照得到這個位置的攝影機。
              <a href={pageHref}>前往 {floor.name} 圖控</a>
            </p>
          )}
          {listed.map((camera) => (
            <article key={camera.id} className="panel alarm-location__feed">
              <strong>{camera.name}</strong>
              <CameraFeed camera={camera} />
              <button type="button" onClick={() => setEnlarged(camera)}>
                開啟大視窗
              </button>
            </article>
          ))}
        </section>
      </div>
      {enlarged && (
        <CameraFeedDialog
          camera={enlarged}
          onClose={() => setEnlarged(undefined)}
        />
      )}
    </div>
  );
}
