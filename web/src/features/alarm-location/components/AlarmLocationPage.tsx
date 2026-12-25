import { useSearchParams } from 'react-router';
import { Link } from 'react-router';
import type { PointLinks } from '@/features/equipment';
import { useState } from 'react';
import { summarizeDevice, StatusMarker } from '@/shared/floor-plan';
import { useMonitoredDevices } from '@/features/graphics';
import { targetHref, loadEquipmentData, siteInfo } from '@/features/equipment';
import { usePlanSrc } from '@/features/site';
import { CameraFeed, CameraFeedDialog, useCameras } from '@/features/cameras';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { ForbiddenError } from '@/shared/api';
import type { Camera } from '@/features/cameras';
import { locationOf } from '../model/alarm-location';
import { LocationPlan } from './LocationPlan';
import './alarm-location.css';

/**
 * 警報位置與攝影機：所在頁面的平面圖只標示發生警報的設備與列出的攝影機，
 * 旁邊列出照得到它的攝影機影像。以 ?point= 或 ?equipment= 開啟。
 */
export function AlarmLocationPage({
  controlSummary,
}: {
  /** 設備卡片的控制摘要，由頁面提供（控制紀錄功能） */
  controlSummary: PointLinks['controlSummary'];
}) {
  const [data] = useState(loadEquipmentData);
  const [query] = useSearchParams();
  const point = data.points.find(({ id }) => id === query.get('point'));
  const equipment = data.equipment.find(
    ({ id }) => id === (point?.equipmentId ?? query.get('equipment')),
  );
  const monitored = useMonitoredDevices(data, { controlSummary });
  const [enlarged, setEnlarged] = useState<Camera>();
  const cameras = useCameras(equipment?.pageId);
  const place = equipment && locationOf(equipment, data, cameras.data ?? []);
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
        <Link to={pageHref}>前往 {floor.name} 圖控</Link>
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
          <h3>照得到的攝影機{cameras.data && `（${listed.length}）`}</h3>
          {!cameras.data &&
            (cameras.error instanceof ForbiddenError ? (
              <p>這個帳號沒有監視的查看權限，不列出攝影機。</p>
            ) : cameras.error ? (
              <LoadError
                what="攝影機"
                error={cameras.error}
                onRetry={() => void cameras.refetch()}
              />
            ) : cameras.isLoading ? (
              <LoadingBlock what="攝影機" minHeight={200} />
            ) : (
              <p>登入後可看攝影機。</p>
            ))}
          {cameras.data && listed.length === 0 && (
            <p>
              沒有照得到這個位置的攝影機。
              <Link to={pageHref}>前往 {floor.name} 圖控</Link>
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
