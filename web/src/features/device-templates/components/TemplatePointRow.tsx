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
import { decodeLabel, settingsSummary } from '../model/settings-summary';
import { areaLabel } from './area-label';
import { NumberInput } from './NumberInput';

/** 改變區段：字組、位元組順序與帶入的設定只適用於同類的區段。 */
function areaPatch(point: TemplatePoint, area: Area): Partial<TemplatePoint> {
  const alike =
    (isRegister(point.area) && isRegister(area)) ||
    (isModbusBit(point.area) && isModbusBit(area));
  return {
    area,
    writable: undefined,
    ...(!isRegister(area) && {
      lowWordFirst: undefined,
      swapBytes: undefined,
    }),
    ...(!alike && { settings: undefined }),
  };
}

const isModbusBit = (area: Area) => area === 'coil' || area === 'discreteInput';

/** 點位表的一列；由現有設備帶入的其他設定列在下方。 */
export function TemplatePointRow({
  points,
  index,
  modbus,
  areas,
  meterOptions,
  onPatch,
  onRemove,
}: {
  points: readonly TemplatePoint[];
  index: number;
  modbus: boolean;
  areas: readonly Area[];
  /** 能源管理設定檔的量測項目；其他子系統沒有此欄 */
  meterOptions?: (typeof meterItems)[keyof typeof meterItems];
  onPatch: (patch: Partial<TemplatePoint>) => void;
  onRemove: () => void;
}) {
  const point = points[index]!;
  const { settings } = point;
  // 帶入的位元、代碼等解碼方式不能改型別與小數位
  const special =
    settings &&
    settings.decode.kind !== 'number' &&
    settings.decode.kind !== 'analog';
  const register = isRegister(point.area) && !special;
  const summary = settingsSummary(point, points);
  const bit = isBitArea(point.area);
  const single = wordsOf(point.format ?? 'uint16') === 1;
  return (
    <>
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
              onPatch(areaPatch(point, event.target.value as Area))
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
            <small className="hint">
              {' '}
              {formatRef(point.area, point.offset)}
            </small>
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
              decodeLabel(settings?.decode ?? { kind: 'bit' })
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
          {bit || special ? (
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
      {summary && (
        <tr className="point-settings">
          <td />
          <td colSpan={11}>{summary}</td>
        </tr>
      )}
    </>
  );
}
