import { useState } from 'react';
import {
  objectTypes,
  areaNames,
  canWrite,
  formatRef,
  formats,
  isBitArea,
  isFloat,
  isRegister,
  type Area,
  type ModbusArea,
  type RegisterFormat,
} from '@/features/communication';
import {
  maxCoilBlock,
  maxRegisterBlock,
  pointWords,
  readRequests,
  templateAddresses,
  templateProblems,
  type DeviceTemplate,
  type TemplatePoint,
} from '../model/device-template';
import { energySubsystem, meterItems } from '@/features/equipment';
import { subsystems } from '@/features/subsystems';

/** 數字欄位：保留輸入文字，空白或非數字回報 NaN，由範本檢查列出問題。 */
function NumberInput({
  value,
  onChange,
  label,
  width = 6,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  width?: number;
}) {
  const [text, setText] = useState(Number.isNaN(value) ? '' : String(value));
  return (
    <input
      aria-label={label}
      inputMode="numeric"
      size={width}
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const trimmed = event.target.value.trim();
        onChange(trimmed === '' ? Number.NaN : Number(trimmed));
      }}
    />
  );
}

const modbusAreas = Object.keys(areaNames) as ModbusArea[];

const areaLabel = (area: Area) =>
  area in areaNames
    ? areaNames[area as ModbusArea].replace(/（.*）/, '')
    : (objectTypes.find((item) => item.area === area)?.code ?? area);

/** 編輯設備設定檔：基本設定、讀取區塊與點位表；問題全部列在下方。 */
export function TemplateEditor({
  value: draft,
  onChange,
}: {
  value: DeviceTemplate;
  onChange: (next: DeviceTemplate) => void;
}) {
  const problems = templateProblems(draft);
  const modbus = draft.protocol === 'modbus';
  const areas: readonly Area[] = modbus
    ? modbusAreas
    : objectTypes.map((item) => item.area);
  const meterOptions =
    draft.subsystemId === energySubsystem
      ? meterItems[draft.meterKind ?? 'electric']
      : undefined;
  const requests =
    problems.length === 0
      ? readRequests(templateAddresses(draft), draft)
      : undefined;

  const set = (patch: Partial<DeviceTemplate>) =>
    onChange({ ...draft, ...patch });
  const setPoint = (index: number, patch: Partial<TemplatePoint>) =>
    set({
      points: draft.points.map((item, at) =>
        at === index ? { ...item, ...patch } : item,
      ),
    });

  function addPoint() {
    const last = draft.points.at(-1);
    const area = last?.area ?? areas[0];
    set({
      points: [
        ...draft.points,
        {
          name: '',
          area,
          offset: last ? last.offset + pointWords(last) : modbus ? 0 : 1,
          format: last?.format,
          decimals: last?.decimals,
          unit: '',
        },
      ],
    });
  }

  return (
    <div className="template-editor">
      <div className="template-head">
        <label>
          <span>型號名稱</span>
          <input
            value={draft.name}
            onChange={(event) => set({ name: event.target.value })}
          />
        </label>
        <label>
          <span>協定</span>
          <select
            value={draft.protocol}
            onChange={(event) => {
              const protocol = event.target.value as DeviceTemplate['protocol'];
              // 協定不同的區段無法沿用，換協定時清空點位表
              if (protocol !== draft.protocol) set({ protocol, points: [] });
            }}
          >
            <option value="modbus">Modbus</option>
            <option value="bacnet">BACnet/IP</option>
          </select>
        </label>
        <label>
          <span>子系統</span>
          <select
            value={draft.subsystemId}
            onChange={(event) => set({ subsystemId: event.target.value })}
          >
            {subsystems.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        {draft.subsystemId === energySubsystem && (
          <label>
            <span>表類型</span>
            <select
              value={draft.meterKind ?? 'electric'}
              onChange={(event) =>
                set({
                  meterKind: event.target.value as DeviceTemplate['meterKind'],
                })
              }
            >
              <option value="electric">電表</option>
              <option value="water">水表</option>
            </select>
          </label>
        )}
        <label>
          <span>迴路數</span>
          <NumberInput
            label="迴路數"
            value={draft.loops}
            width={3}
            onChange={(loops) => set({ loops })}
          />
        </label>
        <label>
          <span>{modbus ? '迴路位址間距' : '迴路物件編號間距'}</span>
          <NumberInput
            label="迴路間距"
            value={draft.loopStride}
            width={5}
            onChange={(loopStride) => set({ loopStride })}
          />
        </label>
        {modbus && (
          <>
            <label
              title={`一次最多讀幾個暫存器，Modbus 上限 ${maxRegisterBlock}`}
            >
              <span>暫存器區塊</span>
              <NumberInput
                label="暫存器區塊"
                value={draft.registerBlock}
                width={4}
                onChange={(registerBlock) => set({ registerBlock })}
              />
            </label>
            <label
              title={`一次最多讀幾個線圈或接點，Modbus 上限 ${maxCoilBlock}`}
            >
              <span>線圈區塊</span>
              <NumberInput
                label="線圈區塊"
                value={draft.coilBlock}
                width={5}
                onChange={(coilBlock) => set({ coilBlock })}
              />
            </label>
          </>
        )}
      </div>
      <p className="hint">
        位址填第 1 迴路的
        {modbus ? '協定位址（自 0 起）' : '物件編號'}，第 n
        迴路＝位址＋(n−1)×間距。
        {modbus &&
          '設備讀取大量位址會回例外碼時，調小區塊大小；跨越設備不存在的位址不會合併讀取。'}
      </p>
      {modbus && (
        <p className="hint">
          小數位用來換算：設備傳 2205、小數位 1，得到 220.5。float
          型別傳來的已是實際值，填 0。
        </p>
      )}

      <div className="table-scroll">
        <table className="connection-table template-points">
          <thead>
            <tr>
              <th scope="col">#</th>
              <th scope="col">名稱</th>
              <th scope="col">{modbus ? '區段' : '物件類型'}</th>
              <th scope="col">{modbus ? '位址' : '編號'}</th>
              {modbus && <th scope="col">型別</th>}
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
            {draft.points.map((point, index) => {
              const register = isRegister(point.area);
              const bit = isBitArea(point.area);
              return (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>
                    <input
                      aria-label={`第 ${index + 1} 點名稱`}
                      size={8}
                      value={point.name}
                      onChange={(event) =>
                        setPoint(index, { name: event.target.value })
                      }
                    />
                  </td>
                  <td>
                    <select
                      aria-label={`第 ${index + 1} 點區段`}
                      value={point.area}
                      onChange={(event) =>
                        setPoint(index, {
                          area: event.target.value as Area,
                          writable: undefined,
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
                      onChange={(offset) => setPoint(index, { offset })}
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
                            setPoint(index, {
                              format,
                              ...(isFloat(format) && { decimals: 0 }),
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
                  <td>
                    {bit ? (
                      '—'
                    ) : (
                      <NumberInput
                        label={`第 ${index + 1} 點小數位`}
                        value={point.decimals ?? 0}
                        width={2}
                        onChange={(decimals) => setPoint(index, { decimals })}
                      />
                    )}
                  </td>
                  <td>
                    <input
                      aria-label={`第 ${index + 1} 點單位`}
                      size={4}
                      value={point.unit}
                      onChange={(event) =>
                        setPoint(index, { unit: event.target.value })
                      }
                    />
                  </td>
                  {meterOptions && (
                    <td>
                      <select
                        aria-label={`第 ${index + 1} 點量測項目`}
                        value={point.meterItem ?? ''}
                        onChange={(event) =>
                          setPoint(index, {
                            meterItem:
                              (event.target
                                .value as TemplatePoint['meterItem']) ||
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
                        onChange={(event) =>
                          setPoint(index, { writable: event.target.checked })
                        }
                      />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() =>
                        set({
                          points: draft.points.filter((_, at) => at !== index),
                        })
                      }
                    >
                      移除
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button type="button" onClick={addPoint}>
        ＋ 點位
      </button>

      {problems.length > 0 ? (
        <ul className="import-problems" aria-label="設定檔問題">
          {problems.map((problem) => (
            <li key={problem}>{problem}</li>
          ))}
        </ul>
      ) : (
        requests && (
          <p className="hint">
            {draft.loops} 個迴路全部啟用時，每輪讀取
            {modbus
              ? ` ${requests.batch} 次（逐點讀取為 ${requests.single} 次）`
              : ` ${requests.single} 個物件`}
            。
          </p>
        )
      )}
    </div>
  );
}
