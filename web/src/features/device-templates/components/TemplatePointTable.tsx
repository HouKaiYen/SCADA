import type { Area } from '@/features/communication';
import type { meterItems } from '@/features/equipment';
import type { DeviceTemplate, TemplatePoint } from '../model/device-template';
import { TemplatePointRow } from './TemplatePointRow';

/** 設定檔的點位表。 */
export function TemplatePointTable({
  value: draft,
  areas,
  meterOptions,
  onPatchPoint,
  onRemovePoint,
}: {
  value: DeviceTemplate;
  areas: readonly Area[];
  meterOptions?: (typeof meterItems)[keyof typeof meterItems];
  onPatchPoint: (index: number, patch: Partial<TemplatePoint>) => void;
  onRemovePoint: (index: number) => void;
}) {
  const modbus = draft.protocol === 'modbus';
  return (
    <div className="table-scroll">
      <table className="connection-table template-points">
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">名稱</th>
            <th scope="col">{modbus ? '區段' : '物件類型'}</th>
            <th scope="col">{modbus ? '位址' : '編號'}</th>
            {modbus && (
              <>
                <th scope="col">型別</th>
                <th scope="col">
                  低字組在前
                  <small>Word swap</small>
                </th>
                <th scope="col">
                  位元組交換
                  <small>Byte swap</small>
                </th>
              </>
            )}
            <th scope="col">小數位</th>
            <th scope="col">單位</th>
            {meterOptions && <th scope="col">量測項目</th>}
            <th scope="col">控制</th>
            <th scope="col">
              <span className="visually-hidden">操作</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {draft.points.map((_, index) => (
            <TemplatePointRow
              key={index}
              points={draft.points}
              index={index}
              modbus={modbus}
              areas={areas}
              meterOptions={meterOptions}
              onPatch={(patch) => onPatchPoint(index, patch)}
              onRemove={() => onRemovePoint(index)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
