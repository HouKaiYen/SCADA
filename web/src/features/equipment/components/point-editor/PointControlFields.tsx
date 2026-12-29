import type { PointProblem } from '@/features/equipment/api/equipment-source';
import type {
  EquipmentData,
  Point,
} from '@/features/equipment/model/equipment';
import { FieldFault } from '../FieldFault';
import { nameOrUnnamed } from '@/shared/lib';

/** 可控制點位的控制方式與回授的實際值。 */
export function PointControlFields({
  point,
  data,
  rejected,
  onPatch,
}: {
  point: Point;
  data: EquipmentData;
  rejected: readonly PointProblem[];
  onPatch: (values: Partial<Point>) => void;
}) {
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  return (
    <>
      {point.writable && binary && (
        <label>
          控制方式
          <select
            value={point.pulse ? 'button' : 'switch'}
            onChange={(event) =>
              onPatch({ pulse: event.target.value === 'button' || undefined })
            }
          >
            <option value="switch">開關（送出開或關）</option>
            <option value="button">按鈕（只送出開）</option>
          </select>
        </label>
      )}
      {point.writable && binary && (
        <p className="hint">
          {point.pulse
            ? '卡片只顯示按鈕，按下時寫入開（1），適用於只接受開的命令，例如燈控模式控制送關會回錯誤。'
            : decode.kind === 'registerBit'
              ? '寫入暫存器位元時只改變此位元，其他位元維持讀到的值。'
              : '卡片顯示開關，可送出開或關。'}
        </p>
      )}
      {point.writable && (
        <FieldFault problems={rejected} field="feedbackPointId">
          <label>
            實際值
            <select
              value={point.feedbackPointId ?? ''}
              onChange={(event) =>
                onPatch({ feedbackPointId: event.target.value || undefined })
              }
            >
              <option value="">（無，只回報指令是否送出）</option>
              {data.points
                .filter(
                  (item) =>
                    item.equipmentId === point.equipmentId &&
                    item.id !== point.id &&
                    !item.writable,
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {nameOrUnnamed(item.pointName)}
                  </option>
                ))}
            </select>
          </label>
        </FieldFault>
      )}
      {point.writable && (
        <p className="hint">
          送出控制後，以此點位讀到的實際值確認設備是否動作；數位顯示
          0、1，類比顯示數值。
        </p>
      )}
    </>
  );
}
