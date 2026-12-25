import {
  isBitArea,
  isRegister,
  objectTypeOf,
  type Address,
} from '@/features/communication';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import type {
  EquipmentData,
  Point,
} from '@/features/equipment/model/equipment';
import { defaultPointIcon } from '@/features/equipment/model/icons';
import { FieldFault } from '../FieldFault';
import { BitDecodeFields } from './BitDecodeFields';
import { decodeFields } from './decode-fields';
import type { PointPatch } from './point-patch';
import { RegisterDecodeFields } from './RegisterDecodeFields';
import { CodeRows } from './StateFields';

/** 依位址種類顯示解碼設定：位元、BACnet 類比與多狀態、暫存器。 */
export function PointDecodeFields({
  point,
  address,
  data,
  rejected,
  patch,
  patchDecode,
  onCommit,
}: {
  point: Point;
  address: Address;
  data: EquipmentData;
  rejected: readonly PointProblem[];
  onCommit: (next: Point) => void;
} & PointPatch) {
  const decode = point.decode;
  const objectType = objectTypeOf(address.area);
  return (
    <>
      {isBitArea(address.area) && (
        <BitDecodeFields
          point={point}
          data={data}
          rejected={rejected}
          onPatch={patch}
          onCommit={onCommit}
        />
      )}
      {decode.kind === 'analog' && (
        <label>
          顯示小數位
          <select
            value={decode.decimals}
            onChange={(event) =>
              patchDecode({ decimals: Number(event.target.value) })
            }
          >
            {Array.from({ length: 7 }, (_, digits) => (
              <option key={digits} value={digits}>
                {digits}
              </option>
            ))}
          </select>
        </label>
      )}
      {decode.kind === 'analog' && (
        <p className="hint">
          BACnet 回傳的就是實際數值，不需設定資料型別與倍率。
        </p>
      )}
      {objectType && decode.kind === 'codeMap' && (
        <FieldFault problems={rejected} field={decodeFields}>
          <fieldset className="decode-fields">
            <legend>狀態代碼</legend>
            <p className="hint">依廠商點表填入各代碼的意義，代碼自 1 起。</p>
            <CodeRows
              codes={decode.codes}
              radix={decode.codeRadix ?? 10}
              firstCode={1}
              onChange={(codes) => patchDecode({ codes })}
              onRadixChange={(codeRadix) => patchDecode({ codeRadix })}
              iconFallback={point.icon ?? defaultPointIcon(point.decode.kind)}
            />
          </fieldset>
        </FieldFault>
      )}
      {isRegister(address.area) && (
        <RegisterDecodeFields
          point={point}
          address={address}
          data={data}
          rejected={rejected}
          patch={patch}
          patchDecode={patchDecode}
        />
      )}
    </>
  );
}
