import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import type { PointLinks } from '@/features/equipment';
import { useState } from 'react';
import { sessionQuery } from '@/features/auth';
import { PlanLegend, StatusMarker, summarizeDevice } from '@/shared/floor-plan';
import { useScreenSubscription } from '@/shared/realtime';
import { pageLayoutQuery, useMonitoredDevices } from '@/features/graphics';
import {
  applyScreenChanges,
  equipmentHomeQuery,
  loadEquipmentData,
  pageScreensQuery,
  pointsOf,
  siteInfo,
  targetHref,
  useEquipmentData,
  useServerEquipment,
} from '@/features/equipment';
import { currentSiteConfig, usePlanSrc, type SitePage } from '@/features/site';
import { CameraFeed, CameraFeedDialog, useCameras } from '@/features/cameras';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { ForbiddenError } from '@/shared/api';
import type { Camera } from '@/features/cameras';
import { locationOf } from '../model/alarm-location';
import { locationLegend } from '../model/location-legend';
import { LocationPlan } from './LocationPlan';
import { nameOrUnnamed } from '@/shared/lib';
import './alarm-location.css';

const notFound = <p className="panel">找不到這則警報的設備或所在頁面。</p>;

type PageProps = {
  /** 設備卡片的控制摘要，由頁面提供（控制紀錄功能） */
  readonly controlSummary: PointLinks['controlSummary'];
};

/**
 * 警報位置與攝影機：所在頁面的平面圖只標示發生警報的設備與列出的攝影機，
 * 旁邊列出照得到它的攝影機影像。以 ?equipment= 開啟，並以 ?point= 指出發生警報的點位；
 * 只有 ?point= 時由已載入的工程資料找出設備。
 */
export function AlarmLocationPage({ controlSummary }: PageProps) {
  const [query] = useSearchParams();
  const pointId = query.get('point') ?? undefined;
  const { data: session } = useQuery(sessionQuery);
  const fromServer = useServerEquipment(session);
  const loaded = loadEquipmentData();
  const equipmentId =
    query.get('equipment') ??
    loaded.points.find(({ id }) => id === pointId)?.equipmentId ??
    '';
  const listed = useQuery({
    ...equipmentHomeQuery(equipmentId),
    enabled: fromServer && equipmentId !== '',
  });
  const home = fromServer
    ? listed.data
    : loaded.equipment.find(({ id }) => id === equipmentId);
  const floor =
    home && currentSiteConfig().pages.find(({ id }) => id === home.pageId);

  if (fromServer && listed.isError)
    return (
      <LoadError
        what="設備"
        error={listed.error}
        onRetry={() => void listed.refetch()}
      />
    );
  if (fromServer && listed.isLoading)
    return <LoadingBlock what="設備" minHeight={200} />;
  if (!home || !floor || floor.kind === 'board') return notFound;
  return (
    <AlarmLocation
      key={equipmentId}
      subsystemId={home.subsystemId}
      floor={floor}
      equipmentId={equipmentId}
      pointId={pointId}
      fromServer={fromServer}
      controlSummary={controlSummary}
    />
  );
}

/** 載入所在頁面的設備、標記位置與即時讀值後顯示。 */
function AlarmLocation({
  subsystemId,
  floor: page,
  equipmentId,
  pointId,
  fromServer,
  controlSummary,
}: PageProps & {
  readonly subsystemId: string;
  readonly floor: SitePage;
  readonly equipmentId: string;
  readonly pointId?: string;
  readonly fromServer: boolean;
}) {
  const screens = useQuery(
    pageScreensQuery(subsystemId, [page.id], fromServer),
  );
  const graphics = useQuery(pageLayoutQuery(subsystemId, page.id));
  const [, setPushes] = useState(0);
  useScreenSubscription(`page:${subsystemId}:${page.id}`, {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => void screens.refetch(),
  });
  const data = useEquipmentData();
  const point = data.points.find(({ id }) => id === pointId);
  const equipment = data.equipment.find(({ id }) => id === equipmentId);
  const monitored = useMonitoredDevices(data, {
    shown: equipment ? pointsOf(data.points, equipment.id) : [],
    controlSummary,
  });
  const [enlarged, setEnlarged] = useState<Camera>();
  const cameras = useCameras(equipment?.pageId);
  const place = equipment && locationOf(equipment, data, cameras.data ?? []);
  const src = usePlanSrc(place?.floor.plan);

  const failed = [screens, graphics].find(({ isError }) => isError);
  if (failed?.error)
    return (
      <LoadError
        what="警報位置"
        error={failed.error}
        onRetry={() => void failed.refetch()}
      />
    );
  if (screens.isLoading || graphics.isLoading)
    return <LoadingBlock what="警報位置" minHeight={200} />;
  if (!equipment || !place) return notFound;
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
          {point && `／${nameOrUnnamed(point.pointName)}`}
        </h2>
        <span className="hint">
          {site.subsystemName(equipment.subsystemId)}｜{floor.name}
        </span>
        <Link to={pageHref}>前往 {floor.name} 圖控</Link>
      </header>
      {src && <PlanLegend items={locationLegend(summary.icon)} />}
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
