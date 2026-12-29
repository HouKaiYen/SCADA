import { addressRef, type Address } from '@/features/communication';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import {
  isNumeric,
  rangeLabel,
} from '@/features/equipment/model/point-decoding';
import { usedAddresses } from '@/features/equipment/model/point-usage';
import {
  type Decoding,
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { defaultPointIcon } from '@/features/equipment/model/icons';
import {
  decodeKinds,
  emptyDecode,
} from '@/features/equipment/model/point-shared';
import { FieldFault } from '../FieldFault';
import { DataTypeFields } from './DataTypeFields';
import { decodeFields } from './decode-fields';
import type { PointPatch } from './point-patch';
import { ScaleFields } from './ScaleFields';
import { BitFieldFields } from './BitFieldFields';
import { CodeRows } from './CodeRows';

/** 暫存器位址的解碼：數值、位元、代碼對照或位元欄位。 */
export function RegisterDecodeFields({
  point,
  address,
  data,
  rejected,
  patch,
  patchDecode,
}: {
  point: Point;
  address: Address;
  data: EquipmentData;
  rejected: readonly PointProblem[];
} & PointPatch) {
  const decode = point.decode;

  function changeKind(kind: Decoding['kind']) {
    const next = emptyDecode(kind);
    patch({
      decode: next,
      writable: point.writable && kind !== 'bitField' && kind !== 'bitCombo',
      alarm: {
        ...point.alarm,
        condition:
          kind === 'registerBit' ? 'on' : isNumeric(next) ? 'high' : 'code',
        threshold: '',
      },
    });
  }

  return (
    <FieldFault problems={rejected} field={decodeFields}>
      <fieldset className="decode-fields">
        <legend>解碼</legend>
        <label>
          方式
          <select
            value={decode.kind}
            onChange={(event) =>
              changeKind(event.target.value as Decoding['kind'])
            }
          >
            {decodeKinds.map((item) => (
              <option key={item.kind} value={item.kind}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {decode.kind === 'number' && (
          <>
            <DataTypeFields
              key={address.id}
              decode={decode}
              address={address}
              rangeText={rangeLabel(point, data)}
              refs={usedAddresses(point, data.addresses).map((item) =>
                item ? addressRef(item) : '（未建立）',
              )}
              onChange={(values) => patchDecode(values)}
            />
            <section
              className="decode-group"
              aria-label="小數位、放大倍率與無效值"
            >
              <h4>小數位、放大倍率與無效值</h4>
              <ScaleFields
                decode={decode}
                address={address}
                data={data}
                unit={point.unit}
                onChange={(values) => patchDecode(values)}
              />
            </section>
          </>
        )}
        {decode.kind === 'registerBit' && (
          <label>
            位元（0–15）
            <select
              value={decode.bit}
              onChange={(event) =>
                patchDecode({ bit: Number(event.target.value) })
              }
            >
              {Array.from({ length: 16 }, (_, bit) => (
                <option key={bit} value={bit}>
                  {bit}
                </option>
              ))}
            </select>
          </label>
        )}
        {decode.kind === 'codeMap' && (
          <CodeRows
            codes={decode.codes}
            radix={decode.codeRadix ?? 10}
            onChange={(codes) => patchDecode({ codes })}
            onRadixChange={(codeRadix) => patchDecode({ codeRadix })}
            iconFallback={point.icon ?? defaultPointIcon(point.decode.kind)}
          />
        )}
        {decode.kind === 'bitField' && (
          <BitFieldFields
            decode={decode}
            iconFallback={point.icon ?? defaultPointIcon(point.decode.kind)}
            onChange={(next) =>
              patch({
                decode: next,
                alarm: {
                  ...point.alarm,
                  condition: isNumeric(next)
                    ? point.alarm.condition === 'code'
                      ? 'high'
                      : point.alarm.condition
                    : 'code',
                },
              })
            }
          />
        )}
      </fieldset>
    </FieldFault>
  );
}
