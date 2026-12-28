import {
  canWrite,
  formatRef,
  formats,
  isBitArea,
  isFloat,
  isRegister,
  wordsOf,
  type Area,
  type RegisterFormat,
} from '@/features/communication';
import type { meterItems } from '@/features/equipment';
import { RemoveButton } from '@/shared/ui';
import type { TemplatePoint } from '../model/device-template';
import { areaLabel } from './area-label';
import { NumberInput } from './NumberInput';

/** 點位表的一列。 */
export function TemplatePointRow({
  point,
  index,
  modbus,
  areas,
  meterOptions,
  onPatch,
  onRemove,
}: {
  point: TemplatePoint;
  index: number;
  modbus: boolean;
  areas: readonly Area[];
  /** 能源管理設定檔的量測項目；其他子系統沒有此欄 */
  meterOptions?: (typeof meterItems)[keyof typeof meterItems];
  onPatch: (patch: Partial<TemplatePoint>) => void;
  onRemove: () => void;
}) {
  const register = isRegister(point.area);
  const bit = isBitArea(point.area);
  const single = wordsOf(point.format ?? 'uint16') === 1;
  return (
    <tr>
      <td>{index + 1}</td>
      <td>
        <input
          aria-label={`第 ${index + 1} 點名稱`}
          size={8}
          value={point.name}
          onChange={(event) => onPatch({ name: event.target.value })}
        />
      </td>
      <td>
        <select
          aria-label={`第 ${index + 1} 點區段`}
          value={point.area}
          onChange={(event) =>
            onPatch({
              area: event.target.value as Area,
              writable: undefined,
              // 線圈、接點與 BACnet 物件沒有字組與位元組順序
              ...(!isRegister(event.target.value as Area) && {
                lowWordFirst: undefined,
                swapBytes: undefined,
              }),
            })
          }
        >
          {areas.map((area) => (
            <option key={area} value={area}>
              {areaLabel(area)}
            </option>
          ))}
        </select>
      </td>
      <td>
        <NumberInput
          label={`第 ${index + 1} 點位址`}
          value={point.offset}
          width={6}
          onChange={(offset) => onPatch({ offset })}
        />
        {modbus && Number.isInteger(point.offset) && (
          <small className="hint"> {formatRef(point.area, point.offset)}</small>
        )}
      </td>
      {modbus && (
        <td>
          {register ? (
            <select
              aria-label={`第 ${index + 1} 點型別`}
              value={point.format ?? 'uint16'}
              onChange={(event) => {
                const format = event.target.value as RegisterFormat;
                onPatch({
                  format,
                  ...(isFloat(format) && { decimals: 0 }),
                  ...(wordsOf(format) === 1 && { lowWordFirst: undefined }),
                });
              }}
            >
              {formats.map((format) => (
                <option key={format}>{format}</option>
              ))}
            </select>
          ) : (
            '位元'
          )}
        </td>
      )}
      {modbus && (
        <>
          <td>
            {register ? (
              <input
                type="checkbox"
                aria-label={`第 ${index + 1} 點低字組在前`}
                title={single ? '16 位元不適用' : undefined}
                disabled={single}
                checked={!single && point.lowWordFirst === true}
                onChange={(event) =>
                  onPatch({ lowWordFirst: event.target.checked })
                }
              />
            ) : (
              '—'
            )}
          </td>
          <td>
            {register ? (
              <input
                type="checkbox"
                aria-label={`第 ${index + 1} 點位元組交換`}
                checked={point.swapBytes === true}
                onChange={(event) =>
                  onPatch({ swapBytes: event.target.checked })
                }
              />
            ) : (
              '—'
            )}
          </td>
        </>
      )}
      <td>
        {bit ? (
          '—'
        ) : (
          <NumberInput
            label={`第 ${index + 1} 點小數位`}
            value={point.decimals ?? 0}
            width={2}
            onChange={(decimals) => onPatch({ decimals })}
          />
        )}
      </td>
      <td>
        <input
          aria-label={`第 ${index + 1} 點單位`}
          size={4}
          value={point.unit}
          onChange={(event) => onPatch({ unit: event.target.value })}
        />
      </td>
      {meterOptions && (
        <td>
          <select
            aria-label={`第 ${index + 1} 點量測項目`}
            value={point.meterItem ?? ''}
            onChange={(event) =>
              onPatch({
                meterItem:
                  (event.target.value as TemplatePoint['meterItem']) ||
                  undefined,
              })
            }
          >
            <option value="">—</option>
            {meterOptions.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </td>
      )}
      <td>
        {canWrite(point.area) ? (
          <input
            type="checkbox"
            aria-label={`第 ${index + 1} 點可控制`}
            checked={point.writable === true}
            onChange={(event) => onPatch({ writable: event.target.checked })}
          />
        ) : (
          '—'
        )}
      </td>
      <td>
        <RemoveButton
          label={`移除第 ${index + 1} 點 ${point.name}`.trim()}
          onClick={onRemove}
        />
      </td>
    </tr>
  );
}
