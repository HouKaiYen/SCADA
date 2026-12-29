import { EquipmentDisplayOptions } from './EquipmentDisplayOptions';
import { monitoringControlSummary } from '../control-summary';
import {
  saveEquipmentDisplay,
  EquipmentGraphic,
  type GraphicLayout,
} from '@/features/graphics';
import { LightingEditor, LightingGraphic } from '@/features/lighting';
import { PointBoardEditor, PointBoardMonitor } from '@/features/point-board';
import { isBoardPage, planSizeOf, type SitePage } from '@/features/site';
import type { Subsystem } from '@/features/subsystems';
import {
  SurveillanceEditor,
  SurveillanceGraphic,
} from '@/features/surveillance';
import { GraphicEditor } from './GraphicEditor';
import { GraphicEmpty } from './GraphicEmpty';
import type { GraphicLayoutDraft } from './use-graphic-layout';

/** 目前頁的圖面或點位總表，依子系統選用監控或編輯畫面；資料讀到後才掛載。 */
export function GraphicContent({
  subsystem,
  editing,
  floor,
  src,
  layout,
  draft,
  onReload,
}: {
  subsystem: Subsystem;
  editing: boolean;
  floor: SitePage;
  /** 平面圖檔位址 */
  src: string | null | undefined;
  layout: GraphicLayout;
  draft: GraphicLayoutDraft;
  onReload: () => void;
}) {
  const { dirty, setDirty, updateLayout } = draft;
  if (isBoardPage(floor))
    return editing ? (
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
    );
  if (src === undefined) return <p role="status">讀取平面圖…</p>;
  const missingText = floor.plan
    ? `找不到 ${floor.name} 的平面圖檔。`
    : `${floor.name} 還沒有平面圖。`;
  const image =
    floor.plan && src
      ? { src, ...planSizeOf(floor.plan), alt: `${floor.name} 平面圖` }
      : undefined;
  // 編輯是在圖面上擺放，沒有圖面時先去上傳
  if (editing && !image) return <GraphicEmpty text={missingText} editing />;
  const notice = (
    <p className="plan-notice">
      {missingText}請由工程人員在「子系統及頁面」上傳。
    </p>
  );

  if (subsystem.id === 'lighting')
    return editing && image ? (
      <LightingEditor
        key={floor.id}
        floor={floor}
        image={image}
        dirty={dirty}
        onDirtyChange={setDirty}
      />
    ) : (
      <LightingGraphic
        key={floor.id}
        floor={floor}
        image={image}
        notice={notice}
      />
    );

  const displayFields = editing && subsystem.id === 'surveillance' && (
    <EquipmentDisplayOptions
      subsystemId={subsystem.id}
      pageId={floor.id}
      layout={layout}
      updateLayout={updateLayout}
    />
  );
  if (subsystem.id === 'surveillance')
    return editing && image ? (
      <SurveillanceEditor
        displayFields={displayFields}
        saveDisplay={() =>
          saveEquipmentDisplay(subsystem.id, layout.equipmentDisplay)
        }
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
    );

  const editor = editing && (
    <GraphicEditor
      markerBaseSize={layout.markerBaseSize}
      moved={Object.keys(layout.positions).length > 0}
      dirty={dirty}
      saved={draft.saved}
      error={draft.saveError}
      onReload={onReload}
      onMarkerSizeChange={(markerBaseSize) =>
        updateLayout((current) => ({ ...current, markerBaseSize }))
      }
      onResetPositions={() =>
        updateLayout((current) => ({ ...current, positions: {} }))
      }
      onSave={() => void draft.save(layout)}
    />
  );
  return (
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
      equipmentDisplay={layout.equipmentDisplay}
      onDisplayChange={(next) =>
        updateLayout((current) => ({
          ...current,
          equipmentDisplay: [
            ...current.equipmentDisplay.filter(
              ({ equipmentId }) => equipmentId !== next.equipmentId,
            ),
            next,
          ],
        }))
      }
      editor={editor}
    />
  );
}
