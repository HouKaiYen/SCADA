import { DeviceCard } from '../../shared/floor-plan/DeviceCard';
import { summarizeDevice } from '../../shared/floor-plan/device-status';
import { StatusMarker } from '../../shared/ui/StatusMarker';
import '../../shared/floor-plan/floor-plan.css';
import type { Equipment, IoData } from './io';
import type { Simulation } from './simulation';
import { useEquipmentDevice } from './use-equipment-device';
import './io.css';

/** 以監控相同的標記與卡片元件，依各點位的模擬值預覽設備呈現。 */
export function EquipmentPreview({
  onArrange,
  ...props
}: {
  equipment: Equipment;
  data: IoData;
  sim: Simulation;
  /** 在預覽中切換點位的警報開關（只改變預覽） */
  onArm?: (pointId: string, armed: boolean) => void;
  /** 調整卡片排列；undefined 為恢復預設 */
  onArrange: (rows: string[][] | undefined) => void;
}) {
  const device = useEquipmentDevice({ ...props, previewNote: true });
  const summary = summarizeDevice(device);

  return (
    <section className="equipment-preview" aria-label="圖控預覽">
      <div className="preview-head">
        <strong>圖控預覽</strong>
        <span className="hint">
          未模擬的點位顯示實際讀值（預覽版為示範資料）；在下方「模擬」欄可改為模擬值，可控制的點位直接操作卡片開關。
        </span>
      </div>
      <div className="preview-body">
        <div className="preview-marker">
          <StatusMarker
            kind={summary.icon.kind}
            state={summary.icon.state}
            frame={summary.frame}
            badge={summary.badge}
          />
          <small>標記</small>
        </div>
        <div className="preview-card">
          {device.points.length || device.controls ? (
            <DeviceCard device={device} onArrange={onArrange} />
          ) : (
            <p className="hint">綁定點位後即可預覽卡片。</p>
          )}
        </div>
      </div>
      {device.points.length > 1 && (
        <div className="preview-arrange">
          <span>拖曳卡片上的點位區塊，可放到其他區塊的上、下、左、右。</span>
          <button
            type="button"
            disabled={!device.cardRows}
            onClick={() => onArrange(undefined)}
          >
            恢復預設排列
          </button>
        </div>
      )}
      {!device.primaryPointId && (
        <p className="hint">尚未指定狀態點位，標記圖示固定顯示停止。</p>
      )}
    </section>
  );
}
