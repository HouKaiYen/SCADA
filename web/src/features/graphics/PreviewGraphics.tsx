import { useState, type ComponentType, type ReactNode } from 'react';
import { defaultMarkerBaseSize } from '../../shared/floor-plan/marker-scale';
import { IntercomFloorPlan } from '../intercom/IntercomFloorPlan';
import type { PreviewSubsystem } from '../subsystems/preview-subsystems';
import { previewFloors } from './devices/preview-floor';
import { LightingCircuitPreview } from './gallery/LightingCircuitPreview';
import { GraphicFloorRail } from './GraphicBoard';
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

function storedNumber(key: string, fallback: number) {
  const value = Number(localStorage.getItem(key));
  return localStorage.getItem(key) === null || !Number.isFinite(value)
    ? fallback
    : value;
}

function GraphicEditor({
  position,
  markerBaseSize,
  saved,
  onPositionChange,
  onMarkerSizeChange,
  onSave,
}: {
  position: number;
  markerBaseSize: number;
  saved: boolean;
  onPositionChange: (value: number) => void;
  onMarkerSizeChange: (value: number) => void;
  onSave: () => void;
}) {
  return (
    <section className="panel wide">
      <h2>圖控編輯</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave();
        }}
      >
        <label htmlFor="position">主要點位水平位置</label>
        <input
          id="position"
          type="range"
          min="20"
          max="80"
          value={position}
          onChange={(event) =>
            onPositionChange(event.currentTarget.valueAsNumber)
          }
        />
        <label htmlFor="marker-size">標記基準大小（原圖像素）</label>
        <input
          id="marker-size"
          type="range"
          min="32"
          max="96"
          step="4"
          value={markerBaseSize}
          onChange={(event) =>
            onMarkerSizeChange(event.currentTarget.valueAsNumber)
          }
        />
        <button className="primary">儲存圖控</button>
        <output aria-live="polite">
          {saved ? '已儲存。重新載入監控圖控即可查看。' : ''}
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
  const positionKey = 'scada-preview-position-' + subsystem.id;
  const markerKey = 'scada-preview-marker-size-' + subsystem.id;
  const [floor, setFloor] = useState<number>(previewFloors[0]);
  const readPosition = (selected: number) =>
    storedNumber(`${positionKey}-${selected}F`, storedNumber(positionKey, 50));
  const [position, setPosition] = useState(() =>
    readPosition(previewFloors[0]),
  );
  const [markerBaseSize, setMarkerBaseSize] = useState(() =>
    storedNumber(markerKey, defaultMarkerBaseSize),
  );
  const [saved, setSaved] = useState(false);

  function selectFloor(selected: number) {
    setFloor(selected);
    setPosition(readPosition(selected));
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

  if (!editing && subsystem.id === 'lighting')
    return workbench(
      'lighting-graphic-page',
      <LightingCircuitPreview floor={floor} />,
    );

  if (!editing && subsystem.id === 'intercom')
    return workbench(
      'graphic-workbench--intercom',
      <div className="panel">
        <IntercomFloorPlan floor={floor} />
      </div>,
    );

  const View = views[subsystem.id] ?? GenericGraphic;
  return workbench(
    'graphic-workbench--plan',
    <View
      subsystem={subsystem}
      floor={floor}
      editing={editing}
      position={position}
      markerBaseSize={markerBaseSize}
      editor={
        editing && (
          <GraphicEditor
            position={position}
            markerBaseSize={markerBaseSize}
            saved={saved}
            onPositionChange={(value) => {
              setPosition(value);
              setSaved(false);
            }}
            onMarkerSizeChange={(value) => {
              setMarkerBaseSize(value);
              setSaved(false);
            }}
            onSave={() => {
              localStorage.setItem(
                `${positionKey}-${floor}F`,
                String(position),
              );
              localStorage.setItem(markerKey, String(markerBaseSize));
              setSaved(true);
            }}
          />
        )
      }
    />,
  );
}
