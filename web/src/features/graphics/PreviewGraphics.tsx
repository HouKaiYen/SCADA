import { useState, type ReactNode } from 'react';
import { loadIo } from '@/features/io/io-store';
import { IntercomFloorPlan } from '@/features/intercom/IntercomFloorPlan';
import { LightingEditor } from '@/features/lighting/LightingEditor';
import { LightingGraphic } from '@/features/lighting/LightingGraphic';
import { loadSiteConfig } from '@/features/site/site-floor-store';
import { isBoardPage, type SiteFloor } from '@/features/site/site-floors';
import { PointBoardEditor } from '@/features/point-board/PointBoardEditor';
import { PointBoardMonitor } from '@/features/point-board/PointBoardMonitor';
import { planSizeOf } from '@/features/site/site-plan';
import { usePlanSrc } from '@/features/site/use-plan-src';
import { SurveillanceEditor } from '@/features/surveillance/SurveillanceEditor';
import { SurveillanceGraphic } from '@/features/surveillance/SurveillanceGraphic';
import type { PreviewSubsystem } from '@/features/subsystems/preview-subsystems';
import {
  loadGraphicLayout,
  saveGraphicLayout,
  type GraphicLayout,
} from './graphic-layout-store';
import { GraphicFloorRail } from './GraphicBoard';
import { MarkerSizeFields } from './MarkerSizeFields';
import { EquipmentGraphic } from './subsystems/EquipmentGraphic';
import './preview-graphics.css';

function GraphicEditor({
  markerBaseSize,
  showLabels,
  moved,
  dirty,
  saved,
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
      </form>
    </section>
  );
}

const hasIntercom = (floorId: string) =>
  loadIo().equipment.some(
    (item) => item.subsystemId === 'intercom' && item.floorId === floorId,
  );

const pagesHref = '/engineering?step=floors';

function GraphicEmpty({ text, editing }: { text: string; editing: boolean }) {
  return (
    <section className="panel graphic-empty">
      <p>{text}</p>
      {editing ? (
        <a href={pagesHref}>前往「子系統及頁面」</a>
      ) : (
        <p>請由工程人員在「子系統及頁面」設定。</p>
      )}
    </section>
  );
}

/** 子系統圖控：頁面導覽只列出該子系統配置的頁面。 */
export function PreviewGraphic(props: {
  subsystem: PreviewSubsystem;
  editing: boolean;
}) {
  const { subsystem, editing } = props;
  const [floors] = useState(() => {
    const config = loadSiteConfig([subsystem.id]);
    const ids = config.subsystemFloors[subsystem.id];
    return config.floors.filter(({ id }) => ids.includes(id));
  });
  return floors.length ? (
    <GraphicPages {...props} floors={floors} />
  ) : (
    <GraphicEmpty text={`${subsystem.name}尚未配置頁面。`} editing={editing} />
  );
}

function GraphicPages({
  subsystem,
  editing,
  floors,
}: {
  subsystem: PreviewSubsystem;
  editing: boolean;
  floors: readonly SiteFloor[];
}) {
  // 網址可指定開啟的頁面（例如警報跳轉），找不到時為第一頁
  const [initialFloor] = useState(
    () =>
      floors.find(
        ({ id }) => id === new URLSearchParams(location.search).get('page'),
      ) ?? floors[0],
  );
  const [floor, setFloor] = useState(initialFloor);
  const src = usePlanSrc(floor.plan);
  const [layout, setLayout] = useState(() =>
    loadGraphicLayout(subsystem.id, initialFloor),
  );
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);

  function updateLayout(change: (current: GraphicLayout) => GraphicLayout) {
    setLayout(change);
    setDirty(true);
    setSaved(false);
  }

  function selectFloor(selected: SiteFloor) {
    if (selected.id === floor.id) return;
    if (dirty && !window.confirm('有未儲存的變更，要放棄並切換頁面嗎？'))
      return;
    setFloor(selected);
    setLayout(loadGraphicLayout(subsystem.id, selected));
    setDirty(false);
    setSaved(false);
  }

  function workbench(className: string, children: ReactNode) {
    return (
      <div className={`graphic-workbench ${className}`}>
        <GraphicFloorRail
          floors={floors}
          selectedId={floor.id}
          onSelect={selectFloor}
        />
        <div className="graphic-workbench__main">{children}</div>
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
      onMarkerSizeChange={(markerBaseSize) =>
        updateLayout((current) => ({ ...current, markerBaseSize }))
      }
      onShowLabelsChange={(showLabels) =>
        updateLayout((current) => ({ ...current, showLabels }))
      }
      onResetPositions={() =>
        updateLayout((current) => ({ ...current, positions: {} }))
      }
      onSave={() => {
        saveGraphicLayout(subsystem.id, floor, layout);
        setDirty(false);
        setSaved(true);
      }}
    />
  );
  return workbench(
    'graphic-workbench--plan',
    <EquipmentGraphic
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
