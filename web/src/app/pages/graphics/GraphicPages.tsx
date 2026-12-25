import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useRef, useState, type ReactNode } from 'react';
import { monitoringControlSummary } from '../control-summary';
import { pageScreensQuery, useServerEquipment } from '@/features/equipment';
import { sessionQuery } from '@/features/auth';
import { LightingEditor } from '@/features/lighting';
import { LightingGraphic } from '@/features/lighting';
import {
  currentSiteConfig,
  isBoardPage,
  type SitePage,
  planSizeOf,
  usePlanSrc,
} from '@/features/site';
import { PointBoardEditor } from '@/features/point-board';
import { PointBoardMonitor, pointBoardKey } from '@/features/point-board';
import { SurveillanceEditor } from '@/features/surveillance';
import { SurveillanceGraphic } from '@/features/surveillance';
import type { Subsystem } from '@/features/subsystems';
import { subsystemGraphicsQuery } from '@/features/graphics';
import { LoadError, LoadingBlock } from '@/shared/ui';
import { useGraphicLocks } from '@/features/graphics';
import { camerasQuery } from '@/features/cameras';
import { GraphicEditor } from './GraphicEditor';
import { GraphicEmpty } from './GraphicEmpty';
import { GraphicWorkbench } from './GraphicWorkbench';
import { useGraphicLayout } from './use-graphic-layout';
import { usePageSubscription } from './use-page-subscription';
import { EquipmentGraphic } from '@/features/graphics';

/** 子系統圖控：頁面導覽只列出該子系統配置的頁面。 */
export function GraphicPage(props: { subsystem: Subsystem; editing: boolean }) {
  const { subsystem, editing } = props;
  const [pages] = useState(() => {
    const config = currentSiteConfig();
    const ids = config.subsystemPages[subsystem.id];
    return config.pages.filter(({ id }) => ids.includes(id));
  });
  const graphics = useQuery({
    ...subsystemGraphicsQuery(subsystem.id, pages),
    enabled: pages.length > 0,
  });
  // 監控畫面的設備與讀值來自伺服器；工程區編輯用完整的設備清單，只取讀值，讓編輯畫面與監控相同
  const { data: session } = useQuery(sessionQuery);
  const pageIds = pages.map(({ id }) => id);
  const fromScreens = useServerEquipment(session);
  const screens = useQuery({
    ...pageScreensQuery(subsystem.id, pageIds, fromScreens),
    enabled: pages.length > 0 && session !== undefined,
  });
  if (!pages.length)
    return (
      <GraphicEmpty
        text={`${subsystem.name}尚未配置頁面。`}
        editing={editing}
      />
    );
  const failed = graphics.isError
    ? graphics
    : !editing && screens.isError
      ? screens
      : null;
  if (failed)
    return (
      <LoadError
        what="圖控版面"
        error={failed.error}
        onRetry={() => void failed.refetch()}
      />
    );
  if (!graphics.data || (!editing && !screens.data))
    return <LoadingBlock what="圖控版面" minHeight={200} />;
  return (
    <GraphicPages
      {...props}
      pages={pages}
      onSnapshotRequired={() => void screens.refetch()}
      onReload={() => graphics.refetch()}
    />
  );
}

function GraphicPages({
  subsystem,
  editing,
  pages,
  onReload,
  onSnapshotRequired,
}: {
  subsystem: Subsystem;
  editing: boolean;
  pages: readonly SitePage[];
  onReload: () => Promise<unknown>;
  /** 即時推送要求重讀快照（畫面內容變更、斷線恢復、切換頁面） */
  onSnapshotRequired: () => void;
}) {
  // 網址可指定開啟的頁面（例如警報跳轉），找不到時為第一頁
  const [search] = useSearchParams();
  const requestedPage = search.get('page');
  const [initialFloor] = useState(
    () => pages.find(({ id }) => id === requestedPage) ?? pages[0],
  );
  const [floor, setFloor] = useState(initialFloor);
  const client = useQueryClient();
  const { data: session } = useQuery(sessionQuery);
  const holders = useGraphicLocks(subsystem.id, editing);
  // 重新讀取後以新內容重新開啟目前頁面的編輯
  const [epoch, setEpoch] = useState(0);
  const floorId = useRef(floor.id);
  usePageSubscription({
    subsystemId: subsystem.id,
    pageId: floor.id,
    editing,
    onSnapshotRequired,
  });
  const src = usePlanSrc(floor.plan);
  const {
    layout,
    dirty,
    setDirty,
    saved,
    saveError,
    clearSaveError,
    save,
    updateLayout,
    load,
  } = useGraphicLayout(subsystem.id, initialFloor);

  function selectFloor(selected: SitePage) {
    if (selected.id === floor.id) return;
    if (dirty && !window.confirm('有未儲存的變更，要放棄並切換頁面嗎？'))
      return;
    floorId.current = selected.id;
    setFloor(selected);
    load(selected);
  }

  async function refresh() {
    const current = floor;
    client.removeQueries({
      queryKey: pointBoardKey(subsystem.id, current.id),
    });
    client.removeQueries({ queryKey: camerasQuery(current.id).queryKey });
    await onReload();
    if (floorId.current !== current.id) return;
    load(current);
    clearSaveError();
    setEpoch((count) => count + 1);
  }

  function workbench(className: string, children: ReactNode) {
    return (
      <GraphicWorkbench
        className={className}
        subsystemId={subsystem.id}
        editing={editing}
        pages={pages}
        floor={floor}
        src={src}
        holders={holders}
        session={session}
        dirty={dirty}
        epoch={epoch}
        onSelectFloor={selectFloor}
        onRefresh={() => void refresh()}
      >
        {children}
      </GraphicWorkbench>
    );
  }

  if (isBoardPage(floor))
    return workbench(
      'graphic-workbench--board',
      editing ? (
        <PointBoardEditor
          key={floor.id}
          subsystemId={subsystem.id}
          page={floor}
          onDirtyChange={setDirty}
        />
      ) : (
        <PointBoardMonitor
          key={floor.id}
          subsystemId={subsystem.id}
          page={floor}
        />
      ),
    );
  if (src === undefined) return workbench('', <p role="status">讀取平面圖…</p>);
  const missingText = floor.plan
    ? `找不到 ${floor.name} 的平面圖檔。`
    : `${floor.name} 還沒有平面圖。`;
  const image =
    floor.plan && src
      ? { src, ...planSizeOf(floor.plan), alt: `${floor.name} 平面圖` }
      : undefined;
  // 編輯是在圖面上擺放，沒有圖面時先去上傳
  if (editing && !image)
    return workbench('', <GraphicEmpty text={missingText} editing />);
  const notice = (
    <p className="plan-notice">
      {missingText}請由工程人員在「子系統及頁面」上傳。
    </p>
  );

  if (subsystem.id === 'lighting')
    return editing && image
      ? workbench(
          '',
          <LightingEditor
            key={floor.id}
            floor={floor}
            image={image}
            dirty={dirty}
            onDirtyChange={setDirty}
          />,
        )
      : workbench(
          'lighting-graphic-page',
          <LightingGraphic
            key={floor.id}
            floor={floor}
            image={image}
            notice={notice}
          />,
        );

  if (subsystem.id === 'surveillance')
    return workbench(
      'graphic-workbench--plan',
      editing && image ? (
        <SurveillanceEditor
          key={floor.id}
          floor={floor}
          image={image}
          dirty={dirty}
          onDirtyChange={setDirty}
        />
      ) : (
        <SurveillanceGraphic
          key={floor.id}
          controlSummary={monitoringControlSummary}
          floor={floor}
          image={image}
          notice={notice}
        />
      ),
    );

  const editor = editing && (
    <GraphicEditor
      markerBaseSize={layout.markerBaseSize}
      showLabels={layout.showLabels}
      moved={Object.keys(layout.positions).length > 0}
      dirty={dirty}
      saved={saved}
      error={saveError}
      onReload={() => void refresh()}
      onMarkerSizeChange={(markerBaseSize) =>
        updateLayout((current) => ({ ...current, markerBaseSize }))
      }
      onShowLabelsChange={(showLabels) =>
        updateLayout((current) => ({ ...current, showLabels }))
      }
      onResetPositions={() =>
        updateLayout((current) => ({ ...current, positions: {} }))
      }
      onSave={() => void save(floor)}
    />
  );
  return workbench(
    'graphic-workbench--plan',
    <EquipmentGraphic
      controlSummary={monitoringControlSummary}
      subsystem={subsystem}
      floor={floor}
      image={image}
      notice={notice}
      editing={editing}
      positions={layout.positions}
      onMove={
        editing
          ? (device, position) =>
              updateLayout((current) => ({
                ...current,
                positions: { ...current.positions, [device.id]: position },
              }))
          : undefined
      }
      markerBaseSize={layout.markerBaseSize}
      showLabels={layout.showLabels}
      editor={editor}
    />,
  );
}
