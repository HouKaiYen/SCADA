import { applyAlarmDefaults, defaultAlarmText } from './alarm-defaults';
import { objectTypeOf } from './bacnet-objects';
import { pairStatesForIcon, toBitPair, toSingleBit } from './bit-pair';
import { PairDecodeFields } from './BitPairFields';
import {
  BitFieldFields,
  CodeRows,
  StateAlarmFields,
  withStates,
} from './StateFields';
import {
  addressRef,
  isBitArea,
  isNumeric,
  isRegister,
  multiStates,
  pointProblem,
  rangeLabel,
  canWrite,
  removeConfirmText,
  removePoint,
  usedAddresses,
  type AlarmCondition,
  type AlarmLevel,
  type Decode,
  type IoAddress,
  type IoData,
  type IoPoint,
} from './io';
import { decodeKinds, emptyDecode, levels, siteInfo } from './point-shared';
import { DataTypeFields } from './DataTypeFields';
import { IconPicker } from './IconPicker';
import { defaultPointIcon, textsForIcon } from './icons';
import { ScaleFields } from './ScaleFields';
import './io.css';

/** 點位設定：設備、名稱、角色、解碼、狀態文字或單位、警報。 */
export function PointEditor({
  point,
  address,
  data,
  onChange,
  onRemoved,
  onChangeAddress,
}: {
  point: IoPoint;
  address: IoAddress;
  data: IoData;
  onChange: (next: IoData) => void;
  onRemoved: () => void;
  onChangeAddress?: () => void;
}) {
  const site = siteInfo();
  const moduleName =
    data.modules.find((item) => item.id === address.moduleId)?.name ?? '';
  const writableArea = canWrite(address.area);
  const decode = point.decode;
  const binary = decode.kind === 'bit' || decode.kind === 'registerBit';
  const pair = decode.kind === 'bitPair';
  const numeric = isNumeric(decode);
  const states = multiStates(point);
  // 雙位元組合與位元欄位只能讀取
  const readOnlyKind = pair || decode.kind === 'bitField';
  const bitAddress = isBitArea(address.area);
  const objectType = objectTypeOf(address.area);
  const problem = pointProblem(point, data);

  function patch(values: Partial<IoPoint>) {
    commit(applyAlarmDefaults(point, { ...point, ...values }, place));
  }
  function commit(next: IoPoint) {
    onChange({
      ...data,
      points: data.points.map((item) => (item.id === point.id ? next : item)),
    });
  }
  function place(equipmentId: string) {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    return {
      floor: site.floorName(equipment?.floorId ?? ''),
      subsystemId: equipment?.subsystemId ?? '',
      equipmentName: equipment?.name ?? '',
    };
  }

  const patchDecode = (values: Partial<Decode>) =>
    patch({ decode: { ...decode, ...values } as Decode });
  const patchAlarm = (values: Partial<IoPoint['alarm']>) =>
    patch({ alarm: { ...point.alarm, ...values } });

  function changeKind(kind: Decode['kind']) {
    const next = emptyDecode(kind);
    patch({
      decode: next,
      writable: point.writable && kind !== 'bitField' && kind !== 'bitPair',
      alarm: {
        ...point.alarm,
        condition:
          kind === 'registerBit' ? 'on' : isNumeric(next) ? 'high' : 'code',
        threshold: '',
      },
    });
  }

  const armingField = (
    <>
      <label className="check-row">
        <input
          type="checkbox"
          checked={point.alarm.armingSwitch === true}
          onChange={(event) =>
            patchAlarm({
              // 取消時存為 false，之後不再依圖示自動勾選
              armingSwitch: event.target.checked,
            })
          }
        />
        提供警報開關
      </label>
      <p className="hint">
        卡片上會出現此點位的警報開關，可手動切換或排程（例如上班時間關閉）；關閉時照常顯示偵測狀態，但不產生警報。
      </p>
    </>
  );

  return (
    <div className="point-editor">
      {problem && <p className="field-error">⚠ {problem}</p>}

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
              ...(decode.kind === 'bitPair' &&
              pairStatesForIcon(icon, point.icon, decode.states)
                ? {
                    decode: withStates(
                      decode,
                      pairStatesForIcon(icon, point.icon, decode.states) ?? [],
                    ),
                  }
                : {}),
            })
          }
        />
      )}

      <div className="field-pair">
        <label>
          點位名稱
          <input
            value={point.pointName}
            placeholder="例如 運轉回授"
            onChange={(event) => patch({ pointName: event.target.value })}
          />
        </label>
        <label>
          讀寫
          <select
            value={point.writable ? 'write' : 'read'}
            disabled={!writableArea || readOnlyKind}
            onChange={(event) =>
              patch(
                event.target.value === 'write'
                  ? { writable: true }
                  : { writable: false, feedbackPointId: undefined },
              )
            }
          >
            <option value="read">唯讀</option>
            <option value="write">可控制</option>
          </select>
        </label>
      </div>
      {readOnlyKind && (
        <p className="hint">{pair ? '雙位元組合' : '位元欄位'}點位只能讀取。</p>
      )}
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
      )}
      {point.writable && (
        <p className="hint">
          送出控制後，以此點位讀到的實際值確認設備是否動作；數位顯示
          0、1，類比顯示數值。
        </p>
      )}

      {bitAddress && (
        <fieldset className="decode-fields">
          <legend>解碼</legend>
          <label>
            方式
            <select
              value={pair ? 'bitPair' : 'bit'}
              onChange={(event) =>
                commit(
                  event.target.value === 'bitPair'
                    ? toBitPair(point, data)
                    : toSingleBit(point),
                )
              }
            >
              <option value="bit">單一位元</option>
              <option value="bitPair">雙位元組合（兩個 DI 合成狀態）</option>
            </select>
          </label>
          {decode.kind === 'bitPair' && (
            <PairDecodeFields
              point={point}
              decode={decode}
              data={data}
              onChange={(next) => patch({ decode: next })}
            />
          )}
        </fieldset>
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
        <fieldset className="decode-fields">
          <legend>狀態代碼</legend>
          <p className="hint">依廠商點表填入各代碼的意義，代碼自 1 起。</p>
          <CodeRows
            codes={decode.codes}
            radix={decode.codeRadix ?? 10}
            firstCode={1}
            onChange={(codes) => patchDecode({ codes })}
            onRadixChange={(codeRadix) => patchDecode({ codeRadix })}
          />
        </fieldset>
      )}
      {isRegister(address.area) && (
        <fieldset className="decode-fields">
          <legend>解碼</legend>
          <label>
            方式
            <select
              value={decode.kind}
              onChange={(event) =>
                changeKind(event.target.value as Decode['kind'])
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
            />
          )}
          {decode.kind === 'bitField' && (
            <BitFieldFields
              decode={decode}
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
      )}

      {binary ? (
        <>
          <div className="field-pair">
            <label>
              值為 0 顯示
              <input
                value={point.offText}
                placeholder="例如 停止"
                onChange={(event) => patch({ offText: event.target.value })}
              />
            </label>
            <label>
              值為 1 顯示
              <input
                value={point.onText}
                placeholder="例如 運轉"
                onChange={(event) => patch({ onText: event.target.value })}
              />
            </label>
          </div>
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
              : '勾選後原始值 0、1 互換，適用於常閉接點或反向輸出。'}
          </p>
        </>
      ) : (
        numeric && (
          <label>
            單位
            <input
              value={point.unit}
              placeholder="例如 A、℃、%"
              onChange={(event) => patch({ unit: event.target.value })}
            />
          </label>
        )
      )}

      <fieldset className="alarm-fields">
        <legend>
          <label className="check-row">
            <input
              type="checkbox"
              checked={point.alarm.enabled}
              onChange={(event) =>
                patchAlarm({ enabled: event.target.checked })
              }
            />
            產生警報
          </label>
        </legend>
        {point.alarm.enabled && states && (
          <>
            <StateAlarmFields
              point={point}
              states={states}
              place={place(point.equipmentId)}
              onChange={(next) => patch({ decode: withStates(decode, next) })}
            />
            {armingField}
          </>
        )}
        {point.alarm.enabled && !states && (
          <>
            <div className="field-pair">
              <label>
                警報條件
                <select
                  value={point.alarm.condition}
                  onChange={(event) =>
                    patchAlarm({
                      condition: event.target.value as AlarmCondition,
                    })
                  }
                >
                  {binary && (
                    <>
                      <option value="on">
                        值為 1（{point.onText || '開'}）
                      </option>
                      <option value="off">
                        值為 0（{point.offText || '關'}）
                      </option>
                    </>
                  )}
                  {numeric && (
                    <>
                      <option value="high">高於</option>
                      <option value="low">低於</option>
                    </>
                  )}
                </select>
              </label>
              {numeric && (
                <label>
                  門檻{point.unit ? `（${point.unit}）` : ''}
                  <input
                    inputMode="decimal"
                    value={point.alarm.threshold}
                    onChange={(event) =>
                      patchAlarm({ threshold: event.target.value })
                    }
                  />
                </label>
              )}
              <label>
                等級
                <select
                  value={point.alarm.level}
                  onChange={(event) =>
                    patchAlarm({ level: event.target.value as AlarmLevel })
                  }
                >
                  {levels.map((level) => (
                    <option key={level}>{level}</option>
                  ))}
                </select>
              </label>
            </div>
            {armingField}
            <label>
              警報文字
              <input
                value={point.alarm.text}
                placeholder={defaultAlarmText(point, place(point.equipmentId))}
                onChange={(event) => patchAlarm({ text: event.target.value })}
              />
            </label>
            <p className="hint">
              警報時顯示：
              <strong>
                {point.alarm.text ||
                  defaultAlarmText(point, place(point.equipmentId))}
              </strong>
            </p>
          </>
        )}
      </fieldset>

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
