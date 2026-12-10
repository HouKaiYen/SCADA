import { useState, type ComponentType, type ReactNode } from 'react';
import { IntercomFloorPlan } from '../intercom/IntercomFloorPlan';
import { LightingEditor } from '../lighting/LightingEditor';
import { LightingGraphic } from '../lighting/LightingGraphic';
import { SurveillanceEditor } from '../surveillance/SurveillanceEditor';
import { SurveillanceGraphic } from '../surveillance/SurveillanceGraphic';
import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import { previewFloors } from './devices/preview-floor';
import {
  loadGraphicLayout,
  saveGraphicLayout,
  type GraphicLayout,
} from './graphic-layout-store';
import { GraphicFloorRail } from './GraphicBoard';
import { MarkerSizeFields } from './MarkerSizeFields';
import { GenericGraphic } from './subsystems/GenericGraphic';
import type { GraphicViewProps } from './subsystems/graphic-view';
import { HvacGraphic } from './subsystems/HvacGraphic';
import { PowerGraphic } from './subsystems/PowerGraphic';
import { SecurityGraphic } from './subsystems/SecurityGraphic';
import { VentilationGraphic } from './subsystems/VentilationGraphic';
import './preview-graphics.css';

const views: Partial<Record<string, ComponentType<GraphicViewProps>>> = {
  ventilation: VentilationGraphic,
  hvac: HvacGraphic,
  power: PowerGraphic,
  safety: SecurityGraphic,
};

/** 監控另有專用畫面，尚未套用圖控編輯的設定 */
const unsupportedEditing = new Set(['intercom']);

function GraphicEditor({
  markerBaseSize,
  moved,
  dirty,
  saved,
  onMarkerSizeChange,
  onResetPositions,
  onSave,
}: {
  markerBaseSize: number;
  /** 本樓層有標記不在預設位置 */
  moved: boolean;
  dirty: boolean;
  saved: boolean;
  onMarkerSizeChange: (value: number) => void;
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
            恢復本樓層預設位置
          </button>
        </fieldset>
        <MarkerSizeFields
          value={markerBaseSize}
          onChange={onMarkerSizeChange}
        />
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

export function PreviewGraphic({
  subsystem,
  editing,
}: {
  subsystem: PreviewSubsystem;
  editing: boolean;
}) {
  const [floor, setFloor] = useState<number>(previewFloors[0]);
  const [layout, setLayout] = useState(() =>
    loadGraphicLayout(subsystem.id, previewFloors[0]),
  );
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);

  function updateLayout(change: (current: GraphicLayout) => GraphicLayout) {
    setLayout(change);
    setDirty(true);
    setSaved(false);
  }

  function selectFloor(selected: number) {
    if (selected === floor) return;
    if (dirty && !window.confirm('有未儲存的變更，要放棄並切換樓層嗎？'))
      return;
    setFloor(selected);
    setLayout(loadGraphicLayout(subsystem.id, selected));
    setDirty(false);
    setSaved(false);
  }

  function workbench(className: string, children: ReactNode) {
    return (
      <div className={`graphic-workbench ${className}`}>
        <GraphicFloorRail floor={floor} onSelect={selectFloor} />
        <div className="graphic-workbench__main">{children}</div>
      </div>
    );
  }

  if (subsystem.id === 'lighting')
    return editing
      ? workbench(
          '',
          <LightingEditor
            key={floor}
            floor={floor}
            dirty={dirty}
            onDirtyChange={setDirty}
          />,
        )
      : workbench(
          'lighting-graphic-page',
          <LightingGraphic key={floor} floor={floor} />,
        );

  if (subsystem.id === 'surveillance')
    return workbench(
      'graphic-workbench--plan',
      editing ? (
        <SurveillanceEditor
          key={floor}
          floor={floor}
          dirty={dirty}
          onDirtyChange={setDirty}
        />
      ) : (
        <SurveillanceGraphic key={floor} floor={floor} />
      ),
    );

  if (!editing && subsystem.id === 'intercom')
    return workbench(
      'graphic-workbench--intercom',
      <div className="panel">
        <IntercomFloorPlan floor={floor} />
      </div>,
    );

  const View = views[subsystem.id] ?? GenericGraphic;
  const canEdit = editing && !unsupportedEditing.has(subsystem.id);
  const editor = canEdit ? (
    <GraphicEditor
      markerBaseSize={layout.markerBaseSize}
      moved={Object.keys(layout.positions).length > 0}
      dirty={dirty}
      saved={saved}
      onMarkerSizeChange={(markerBaseSize) =>
        updateLayout((current) => ({ ...current, markerBaseSize }))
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
  ) : (
    editing && (
      <section className="panel wide">
        <h2>圖控編輯</h2>
        <p>{subsystem.name}的監控畫面尚未支援調整標記位置與大小。</p>
      </section>
    )
  );
  return workbench(
    'graphic-workbench--plan',
    <View
      subsystem={subsystem}
      floor={floor}
      editing={editing}
      positions={layout.positions}
      onMove={
        canEdit
          ? (device, position) =>
              updateLayout((current) => ({
                ...current,
                positions: { ...current.positions, [device.id]: position },
              }))
          : undefined
      }
      markerBaseSize={layout.markerBaseSize}
      editor={editor}
    />,
  );
}
