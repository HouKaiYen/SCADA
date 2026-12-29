import { toBitCombo, toSingleBit } from '@/features/equipment/model/bit-combo';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import type {
  EquipmentData,
  Point,
} from '@/features/equipment/model/equipment';
import { FieldFault } from '../FieldFault';
import { ComboDecodeFields } from './BitComboFields';
import { decodeFields } from './decode-fields';

/** 位元位址的解碼：單一位元或多位元組合。 */
export function BitDecodeFields({
  point,
  data,
  rejected,
  onPatch,
  onCommit,
}: {
  point: Point;
  data: EquipmentData;
  rejected: readonly PointProblem[];
  onPatch: (values: Partial<Point>) => void;
  /** 整個點位換新（切換單一位元與多位元組合） */
  onCommit: (next: Point) => void;
}) {
  const decode = point.decode;
  const combo = decode.kind === 'bitCombo';
  return (
    <FieldFault problems={rejected} field={decodeFields}>
      <fieldset className="decode-fields">
        <legend>解碼</legend>
        <label>
          方式
          <select
            value={combo ? 'bitCombo' : 'bit'}
            onChange={(event) =>
              onCommit(
                event.target.value === 'bitCombo'
                  ? toBitCombo(point, data)
                  : toSingleBit(point),
              )
            }
          >
            <option value="bit">單一位元</option>
            <option value="bitCombo">多位元組合（2–8 個 DI 合成狀態）</option>
          </select>
        </label>
        {decode.kind === 'bitCombo' && (
          <ComboDecodeFields
            point={point}
            decode={decode}
            data={data}
            onChange={(next) => onPatch({ decode: next })}
          />
        )}
      </fieldset>
    </FieldFault>
  );
}
