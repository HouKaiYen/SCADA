import { applyAlarmDefaults } from '@/features/equipment/model/alarm-defaults';
import {
  objectTypeOf,
  addressRef,
  isBitArea,
  isRegister,
  canWrite,
  type Address,
} from '@/features/communication';
import {
  comboStatesForIcon,
  toBitCombo,
  toSingleBit,
} from '@/features/equipment/model/bit-combo';
import { ComboDecodeFields } from './BitComboFields';
import { PointAlarmFields } from './PointAlarmFields';
import { hasHistory } from '@/features/equipment/model/history-sampling';
import { PointHistoryFields } from './PointHistoryFields';
import { BitFieldFields, CodeRows, withStates } from './StateFields';
import {
  isNumeric,
  pointProblem,
  rangeLabel,
  removeConfirmText,
  removePoint,
  usedAddresses,
  type Decoding,
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import {
  decodeKinds,
  emptyDecode,
  siteInfo,
} from '@/features/equipment/model/point-shared';
import { DataTypeFields } from './DataTypeFields';
import { IconPicker } from '../IconPicker';
import {
  defaultPointIcon,
  textsForIcon,
} from '@/features/equipment/model/icons';
import {
  problemsOfPoint,
  problemText,
  useSyncStatus,
} from '@/features/equipment/api/use-sync-status';
import { FieldFault } from '../FieldFault';
import type { PointProblem } from '@/features/equipment/api/equipment-source';
import { ScaleFields } from './ScaleFields';
import type { PointLinks } from '@/features/equipment/model/point-links';
import '../equipment.css';

/** 解碼區塊對應的伺服器欄位；狀態文字隨解碼一起顯示。 */
const decodeFields = ['decode', 'states'];
/** 已在欄位旁顯示原因的伺服器欄位，其餘原因列在點位設定頂端。 */
const markedFields = [
  'addressId',
  'writable',
  'feedbackPointId',
  'alarm',
  ...decodeFields,
];

/** 點位名稱必填，且不超過 160 字（與伺服器規則一致）。 */
const pointNameProblem = (name: string) => {
  const text = name.trim();
  if (text.length === 0) return '請輸入點位名稱';
  return text.length > 160 ? '點位名稱不可超過 160 字' : undefined;
};

/** 點位設定：設備、名稱、角色、解碼、狀態文字或單位、警報。 */
export function PointEditor({
  point,
  address,
  data,
  onChange,
  onRemoved,
  onChangeAddress,
  links,
}: {
  point: Point;
  address: Address;
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
  onRemoved: () => void;
  onChangeAddress?: () => void;
  links: PointLinks;
}) {
  const site = siteInfo();
  const moduleName =
    data.modules.find((item) => item.id === address.moduleId)?.name ?? '';
  const writableArea = canWrite(address.area);
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  const combo = decode.kind === 'bitCombo';
  const numeric = isNumeric(decode);
  // 多位元組合與位元欄位只能讀取
  const readOnlyKind = combo || decode.kind === 'bitField';
  const bitAddress = isBitArea(address.area);
  const objectType = objectTypeOf(address.area);
  const problem = pointProblem(point, data);
  const rejected = problemsOfPoint(useSyncStatus().problems, point.id);
  // 名稱沒填或太長：當場標在輸入框上；伺服器對此只回籠統訊息，已標出就不再重複列在頂端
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

  function patch(values: Partial<Point>) {
    commit(applyAlarmDefaults(point, { ...point, ...values }, place));
  }
  function commit(next: Point) {
    onChange({
      ...data,
      points: data.points.map((item) => (item.id === point.id ? next : item)),
    });
  }
  function place(equipmentId: string) {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    return {
      floor: site.pageName(equipment?.pageId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  }

  const patchDecode = (values: Partial<Decoding>) =>
    patch({ decode: { ...decode, ...values } as Decoding });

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
    <div className="point-editor">
      {problem && <p className="field-error">⚠ {problem}</p>}
      {rejected
        .filter(
          (item) =>
            !markedFields.includes(item.field ?? '') &&
            !(nameProblem && item.field === undefined),
        )
        .map((item) => (
          <p
            key={`${item.field ?? ''}|${item.message}`}
            className="field-error"
            role="alert"
          >
            ⚠ 伺服器不接受：{problemText(item)}
          </p>
        ))}

      <FieldFault problems={rejected} field="addressId">
        <div className="point-address">
          <span>
            {objectType ? 'BACnet 物件：' : '通訊位址：'}
            <strong>
              {moduleName}｜{rangeLabel(point, data)}
            </strong>
          </span>
          {onChangeAddress && (
            <button type="button" onClick={onChangeAddress}>
              {objectType ? '更換物件' : '更換位址'}
            </button>
          )}
        </div>
      </FieldFault>

      <label>
        設備
        <select
          value={point.equipmentId}
          onChange={(event) => patch({ equipmentId: event.target.value })}
        >
          {data.equipment.map((item) => (
            <option key={item.id} value={item.id}>
              {site.label(item)}
            </option>
          ))}
        </select>
      </label>

      {numeric && !point.writable ? (
        <p className="hint">數值點位在圖控卡片上只顯示名稱、數值與單位。</p>
      ) : point.writable ? (
        <p className="hint">
          {decode.kind === 'codeMap'
            ? '可控制的代碼對照在圖控卡片上顯示為開關（2 個代碼，第一個為關）或選單（3 個以上）。'
            : '可控制的點位在圖控卡片上顯示為開關或設定值控制。'}
        </p>
      ) : (
        <IconPicker
          label="點位圖示"
          value={point.icon}
          fallback={defaultPointIcon(point.decode.kind)}
          onChange={(icon) =>
            patch({
              icon,
              // 數位點位帶入圖示對應的顯示文字（自訂過的不變）
              ...(binary
                ? textsForIcon(icon, point.icon, point.offText, point.onText)
                : {}),
              // 雙位元組合帶入圖示對應的組合狀態（例如 ATS）
              ...(decode.kind === 'bitCombo' &&
              comboStatesForIcon(icon, point.icon, decode.states)
                ? {
                    decode: withStates(
                      decode,
                      comboStatesForIcon(icon, point.icon, decode.states) ?? [],
                    ),
                  }
                : {}),
            })
          }
        />
      )}

      <div className="field-pair">
        <FieldFault problems={nameFault} field="pointName">
          <label>
            點位名稱
            <input
              value={point.pointName}
              placeholder="例如 運轉回授"
              aria-invalid={nameProblem ? true : undefined}
              onChange={(event) => patch({ pointName: event.target.value })}
            />
          </label>
        </FieldFault>
        <FieldFault problems={rejected} field="writable">
          <label>
            讀寫
            <select
              value={point.writable ? 'write' : 'read'}
              disabled={!writableArea || readOnlyKind}
              onChange={(event) => {
                const writable = event.target.value === 'write';
                if (!writable && point.writable) {
                  const warning = links.usageWarning(
                    point.id,
                    'control',
                    '改為唯讀',
                  );
                  if (
                    warning &&
                    !window.confirm(`${warning}
確定改為唯讀？`)
                  )
                    return;
                }
                patch(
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
      {point.writable && binary && (
        <label>
          控制方式
          <select
            value={point.pulse ? 'button' : 'switch'}
            onChange={(event) =>
              patch({ pulse: event.target.value === 'button' || undefined })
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
                patch({ feedbackPointId: event.target.value || undefined })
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
                    {item.pointName || '（未命名）'}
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

      {/* 訊號反向直接作用在原始訊號上，先反向才進行解碼、顯示與警報判斷，所以排在解碼設定之前 */}
      {binary && (
        <div className="invert-field">
          <label className="check-row invert-row">
            <input
              type="checkbox"
              checked={
                (decode.kind === 'bit' || decode.kind === 'registerBit') &&
                decode.invert === true
              }
              onChange={(event) =>
                patchDecode({ invert: event.target.checked || undefined })
              }
            />
            訊號反向（常閉接點）
          </label>
          <p className="hint invert-hint">
            {(decode.kind === 'bit' || decode.kind === 'registerBit') &&
            decode.invert
              ? `原始值 0 顯示「${point.onText || '1'}」、1 顯示「${point.offText || '0'}」${point.writable ? '；控制時寫入相反的值' : ''}。`
              : '對原始訊號直接反向（0、1 互換），之後才解碼、顯示與判斷警報；適用於常閉接點或反向輸出。'}
          </p>
        </div>
      )}
      {bitAddress && (
        <FieldFault problems={rejected} field={decodeFields}>
          <fieldset className="decode-fields">
            <legend>解碼</legend>
            <label>
              方式
              <select
                value={combo ? 'bitCombo' : 'bit'}
                onChange={(event) =>
                  commit(
                    event.target.value === 'bitCombo'
                      ? toBitCombo(point, data)
                      : toSingleBit(point),
                  )
                }
              >
                <option value="bit">單一位元</option>
                <option value="bitCombo">
                  多位元組合（2–8 個 DI 合成狀態）
                </option>
              </select>
            </label>
            {decode.kind === 'bitCombo' && (
              <ComboDecodeFields
                point={point}
                decode={decode}
                data={data}
                onChange={(next) => patch({ decode: next })}
              />
            )}
          </fieldset>
        </FieldFault>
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
      )}

      <FieldFault problems={rejected} field="alarm">
        <PointAlarmFields
          links={links}
          point={point}
          data={data}
          onChange={onChange}
        />
      </FieldFault>

      {hasHistory(data, point) && (
        <PointHistoryFields
          key={point.id}
          point={point}
          data={data}
          onChange={onChange}
        />
      )}

      <button
        type="button"
        onClick={() => {
          if (!window.confirm(removeConfirmText(data, point))) return;
          onChange(removePoint(data, point.id));
          onRemoved();
        }}
      >
        移除此點位（{addressRef(address)}）
      </button>
    </div>
  );
}
