import { DeviceCard, summarizeDevice, StatusMarker } from '@/shared/floor-plan';
import type { Equipment, EquipmentData } from '../model/equipment';
import { useEquipmentDevice } from '../hooks/use-equipment-device';
import { previewPermission } from '../model/control-permission';
import type { PointLinks } from '../model/point-links';
import './equipment.css';

/** 以監控相同的標記與卡片元件，預覽設備呈現，只顯示實際讀值。 */
export function EquipmentPreview({
  onArrange,
  ...props
}: {
  equipment: Equipment;
  data: EquipmentData;
  /** 調整卡片排列；undefined 為恢復預設 */
  onArrange: (rows: string[][] | undefined) => void;
  controlSummary: PointLinks['controlSummary'];
}) {
  const device = useEquipmentDevice({
    ...props,
    permission: previewPermission,
  });
  const summary = summarizeDevice(device);

  return (
    <section className="equipment-preview" aria-label="圖控預覽">
      <div className="preview-head">
        <strong>圖控預覽</strong>
        <span className="hint">
          顯示設備目前的實際讀值與通訊狀態，沒有讀值時顯示原因。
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
