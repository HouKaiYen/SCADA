import { canWrite, objectTypeOf, type Address } from '@/features/communication';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import type { Point } from '@/features/equipment/model/equipment';
import type { PointLinks } from '@/features/equipment/model/point-links';
import { pointNameProblem } from '@/features/equipment/model/point-name';
import { confirmAction } from '@/shared/ui';
import { FieldFault } from '../FieldFault';

/** 點位名稱與讀寫，附只能讀取的原因。 */
export function PointAccessFields({
  point,
  address,
  rejected,
  links,
  onPatch,
}: {
  point: Point;
  address: Address;
  rejected: readonly PointProblem[];
  links: PointLinks;
  onPatch: (values: Partial<Point>) => void;
}) {
  const writableArea = canWrite(address.area);
  const combo = point.decode.kind === 'bitCombo';
  // 多位元組合與位元欄位只能讀取
  const readOnlyKind = combo || point.decode.kind === 'bitField';
  const objectType = objectTypeOf(address.area);
  // 名稱沒填或太長：當場標在輸入框上
  const nameProblem = pointNameProblem(point.pointName);
  const nameFault: PointProblem[] = nameProblem
    ? [
        {
          equipmentId: point.equipmentId,
          pointId: point.id,
          field: 'pointName',
          message: nameProblem,
        },
      ]
    : [];
  return (
    <>
      <div className="field-pair">
        <FieldFault problems={nameFault} field="pointName">
          <label>
            點位名稱
            <input
              value={point.pointName}
              placeholder="例如 運轉回授"
              aria-invalid={nameProblem ? true : undefined}
              onChange={(event) => onPatch({ pointName: event.target.value })}
            />
          </label>
        </FieldFault>
        <FieldFault problems={rejected} field="writable">
          <label>
            讀寫
            <select
              value={point.writable ? 'write' : 'read'}
              disabled={!writableArea || readOnlyKind}
              onChange={async (event) => {
                const writable = event.target.value === 'write';
                if (!writable && point.writable) {
                  const warning = links.usageWarning(
                    point.id,
                    'control',
                    '改為唯讀',
                  );
                  if (
                    warning &&
                    !(await confirmAction({
                      action: '改為唯讀',
                      message: `${warning}
確定改為唯讀？`,
                    }))
                  )
                    return;
                }
                onPatch(
                  writable
                    ? { writable: true }
                    : { writable: false, feedbackPointId: undefined },
                );
              }}
            >
              <option value="read">唯讀</option>
              <option value="write">可控制</option>
            </select>
          </label>
        </FieldFault>
      </div>
      {readOnlyKind && (
        <p className="hint">
          {combo ? '多位元組合' : '位元欄位'}點位只能讀取。
        </p>
      )}
      {point.writable && links.controlSummary(point.id, false)}
      {!writableArea && !readOnlyKind && (
        <p className="hint">
          {objectType
            ? `${objectType.code}（${objectType.name}）`
            : address.area === 'discreteInput'
              ? 'Discrete Input（1x）'
              : 'Input Register（3x）'}
          只能讀取，無法控制。
        </p>
      )}
      {point.writable && objectType?.area.endsWith('Value') && (
        <p className="hint">
          {objectType.code}（{objectType.name}
          ）是否可寫入由設備決定，請以廠商點表為準。
        </p>
      )}
    </>
  );
}
