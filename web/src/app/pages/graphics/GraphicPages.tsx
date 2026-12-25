import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { Link } from 'react-router';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { monitoringControlSummary } from '../control-summary';
import {
  applyScreenChanges,
  loadEquipmentData,
  pageScreensQuery,
  useServerEquipment,
} from '@/features/equipment';
import { useScreenSubscription } from '@/shared/realtime';
import { sessionQuery } from '@/features/auth';
import { IntercomFloorPlan } from '@/features/intercom';
import { LightingEditor } from '@/features/lighting';
import { VirtualButtonBar } from '@/features/automation';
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
import {
  loadGraphicLayout,
  saveFailure,
  saveGraphicLayout,
  subsystemGraphicsQuery,
  type GraphicLayout,
} from '@/features/graphics';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  GraphicFloorRail,
  GraphicLockScope,
  useGraphicLocks,
} from '@/features/graphics';
import { camerasQuery } from '@/features/cameras';
import { MarkerSizeFields } from '@/features/graphics';
import { EquipmentGraphic } from '@/features/graphics';

function GraphicEditor({
  markerBaseSize,
  showLabels,
  moved,
  dirty,
  saved,
  error,
  onReload,
  onMarkerSizeChange,
  onShowLabelsChange,
  onResetPositions,
  onSave,
}: {
  markerBaseSize: number;
  showLabels: boolean;
  /** 本頁有標記不在預設位置 */
  moved: boolean;
  dirty: boolean;
  saved: boolean;
  /** 儲存失敗的原因 */
  error?: string;
  /** 被他人更新後重新讀取伺服器的內容 */
  onReload: () => void;
  onMarkerSizeChange: (value: number) => void;
  onShowLabelsChange: (value: boolean) => void;
  onResetPositions: () => void;
  onSave: () => void;
}) {
  return (
    <section className="panel wide">
      <h2>圖控編輯</h2>
      <form
        className="graphic-editor"
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <fieldset>
          <legend>標記位置</legend>
          <p>
            直接拖曳圖面上的標記。選取標記後可用方向鍵微調，按住 Shift
            移動較多。
          </p>
          <button type="button" disabled={!moved} onClick={onResetPositions}>
            恢復本頁預設位置
          </button>
        </fieldset>
        <MarkerSizeFields
          value={markerBaseSize}
          onChange={onMarkerSizeChange}
        />
        <fieldset>
          <legend>標記文字</legend>
          <label className="graphic-editor__check">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(event) =>
                onShowLabelsChange(event.currentTarget.checked)
              }
            />
            在標記下方顯示設備名稱
          </label>
          <small>套用到此子系統的所有頁面。</small>
        </fieldset>
        <button className="primary" disabled={!dirty}>
          儲存圖控
        </button>
        <output aria-live="polite">
          {dirty
            ? '有未儲存的變更。'
            : saved
              ? '已儲存，監控圖控重新載入後更新。'
              : ''}
        </output>
        {error && (
          <p role="alert">
            {error}
            <button type="button" onClick={onReload}>
              重新讀取
            </button>
          </p>
        )}
      </form>
    </section>
  );
}

const hasIntercom = (pageId: string) =>
  loadEquipmentData().equipment.some(
    (item) => item.subsystemId === 'intercom' && item.pageId === pageId,
  );

const pagesHref = '/engineering?step=pages';

function GraphicEmpty({ text, editing }: { text: string; editing: boolean }) {
  return (
    <section className="panel graphic-empty">
      <p>{text}</p>
      {editing ? (
        <Link to={pagesHref}>前往「子系統及頁面」</Link>
      ) : (
        <p>請由工程人員在「子系統及頁面」設定。</p>
      )}
    </section>
  );
}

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
  // 訂閱目前頁面的即時讀值；讀值存在共用的讀值表，套用後以計數重新繪製
  const [, setPushes] = useState(0);
  useScreenSubscription(`page:${subsystem.id}:${floor.id}`, {
    onChanges: ({ changes }) => {
      if (applyScreenChanges(changes)) setPushes((count) => count + 1);
    },
    onSnapshotRequired: () => {
      onSnapshotRequired();
      // 點位總表的分區與格子也可能被改過；編輯中不重讀，避免影響尚未儲存的修改
      if (editing) return;
      void client.invalidateQueries({
        queryKey: pointBoardKey(subsystem.id, floor.id),
      });
    },
  });
  const src = usePlanSrc(floor.plan);
  const [layout, setLayout] = useState(() =>
    loadGraphicLayout(subsystem.id, initialFloor),
  );
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  async function save() {
    try {
      await saveGraphicLayout(subsystem.id, floor, layout);
      setDirty(false);
      setSaved(true);
      setSaveError(undefined);
    } catch (error) {
      setSaveError(saveFailure(error));
    }
  }

  function updateLayout(change: (current: GraphicLayout) => GraphicLayout) {
    setLayout(change);
    setDirty(true);
    setSaved(false);
  }

  function selectFloor(selected: SitePage) {
    if (selected.id === floor.id) return;
    if (dirty && !window.confirm('有未儲存的變更，要放棄並切換頁面嗎？'))
      return;
    floorId.current = selected.id;
    setFloor(selected);
    setLayout(loadGraphicLayout(subsystem.id, selected));
    setDirty(false);
    setSaved(false);
  }

  async function refresh() {
    const current = floor;
    client.removeQueries({
      queryKey: pointBoardKey(subsystem.id, current.id),
    });
    client.removeQueries({ queryKey: camerasQuery(current.id).queryKey });
    await onReload();
    if (floorId.current !== current.id) return;
    setLayout(loadGraphicLayout(subsystem.id, current));
    setDirty(false);
    setSaved(false);
    setSaveError(undefined);
    setEpoch((count) => count + 1);
  }

  function workbench(className: string, children: ReactNode) {
    // 編輯版面要先登記這一頁；沒有圖面可擺放時沒有東西可改
    const lockable =
      editing && (isBoardPage(floor) || Boolean(floor.plan && src));
    return (
      <div className={`graphic-workbench ${className}`}>
        <GraphicFloorRail
          pages={pages}
          selectedId={floor.id}
          onSelect={selectFloor}
          holders={editing ? holders : undefined}
        />
        <div className="graphic-workbench__main">
          {!editing && (
            <VirtualButtonBar
              // 與圖面元件同層，key 不可和它們的 floor.id 重複，否則切換樓層時舊的按鍵列會殘留
              key={`buttons-${floor.id}`}
              subsystemId={subsystem.id}
              pageId={floor.id}
            />
          )}
          {lockable ? (
            <GraphicLockScope
              key={floor.id}
              subsystemId={subsystem.id}
              pageId={floor.id}
              ownName={session?.username}
              canTakeOver={session?.manageRoles === true}
              dirty={dirty}
              onRefresh={() => void refresh()}
            >
              <Fragment key={epoch}>{children}</Fragment>
            </GraphicLockScope>
          ) : (
            children
          )}
        </div>
      </div>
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

  // 尚未在「設備與點位」建立對講機的頁面，保留警報操作的示範
  if (!editing && subsystem.id === 'intercom' && !hasIntercom(floor.id))
    return workbench(
      'graphic-workbench--intercom',
      <div className="panel">
        <IntercomFloorPlan floor={floor} image={image} notice={notice} />
      </div>,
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
      onSave={() => void save()}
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
