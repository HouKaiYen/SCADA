import { useState } from 'react';
import { StatusBadge } from '../communication/CommunicationStep';
import { refreshAlarmTexts } from './alarm-defaults';
import { AddressPicker } from './AddressPicker';
import { EquipmentCopyForm } from './EquipmentCopyForm';
import { codeLabel } from './code-radix';
import { EquipmentPreview } from './EquipmentPreview';
import { IconPicker } from './IconPicker';
import { defaultEquipmentIcon } from './icons';
import {
  accessSummary,
  alarmLevelOf,
  alarmSummary,
  canWrite,
  decodeSummary,
  equipmentStatus,
  newPoint,
  bitLabel,
  multiStates,
  radixOf,
  placeBits,
  pointProblem,
  removeConfirmText,
  removePoint,
  rangeLabel,
  type Decode,
  type IoAddress,
  type IoData,
  type IoPoint,
} from './io';
import { PointEditor } from './PointEditor';
import { emptyDecode, siteInfo } from './point-shared';
import { SimCell } from './SimCell';
import { isArmed, type Simulation } from './simulation';
import './io.css';

type Picking = { mode: 'add' } | { mode: 'replace'; pointId: string };

/** ③ 主要流程：依子系統與樓層建立設備，在設備底下挑選通訊位址綁定為點位。 */
export function EquipmentStep({
  data,
  onChange,
  onCheckAddress,
}: {
  data: IoData;
  onChange: (next: IoData) => void;
  onCheckAddress: (addressId: string) => void;
}) {
  const site = siteInfo();
  const [subsystemFilter, setSubsystemFilter] = useState('all');
  const [floorFilter, setFloorFilter] = useState('all');
  const [selected, setSelected] = useState<string | undefined>(
    () => data.equipment[0]?.id,
  );
  const [selectedPoint, setSelectedPoint] = useState<string>();
  const [picking, setPicking] = useState<Picking>();
  const [adding, setAdding] = useState(false);
  const [copying, setCopying] = useState(false);
  const [sim, setSim] = useState<Simulation>({});

  const filterFloors =
    subsystemFilter === 'all' ? site.floors : site.floorsOf(subsystemFilter);
  const equipmentList = data.equipment.filter(
    (item) =>
      (subsystemFilter === 'all' || item.subsystemId === subsystemFilter) &&
      (floorFilter === 'all' || item.floorId === floorFilter),
  );
  const equipment = data.equipment.find((item) => item.id === selected);
  const points = data.points.filter((item) => item.equipmentId === selected);
  const point = points.find((item) => item.id === selectedPoint);
  const pointAddress = data.addresses.find(
    (item) => item.id === point?.addressId,
  );

  function selectEquipment(id: string | undefined) {
    setSelected(id);
    setSelectedPoint(undefined);
    setPicking(undefined);
    setSim({});
  }

  function updateEquipment(values: Partial<(typeof data.equipment)[number]>) {
    if (!equipment) return;
    const next = { ...equipment, ...values };
    const placeOf = (item: typeof equipment) => ({
      floor: site.floorName(item.floorId),
      subsystemId: item.subsystemId,
      equipmentName: item.name,
    });
    // 仍為預設值的警報文字跟著設備名稱與樓層更新
    const refreshed = refreshAlarmTexts(
      data.points.filter((item) => item.equipmentId === equipment.id),
      placeOf(equipment),
      placeOf(next),
    );
    onChange({
      ...data,
      equipment: data.equipment.map((item) =>
        item.id === equipment.id ? next : item,
      ),
      points: data.points.map(
        (item) => refreshed.find((point) => point.id === item.id) ?? item,
      ),
    });
  }

  function pick(address: IoAddress, kind: Decode['kind']) {
    if (!equipment || !picking) return;
    const decode = placeBits(emptyDecode(kind), data.points, address.id);
    if (picking.mode === 'add') {
      const created = newPoint(address, equipment.id, decode);
      onChange({ ...data, points: [...data.points, created] });
      setSelectedPoint(created.id);
    } else {
      onChange({
        ...data,
        points: data.points.map((item) => {
          if (item.id !== picking.pointId) return item;
          const sameKind =
            (item.decode.kind === 'bit') === (decode.kind === 'bit') &&
            item.decode.kind === decode.kind;
          return {
            ...item,
            writable: item.writable && canWrite(address.area),
            feedbackPointId:
              item.writable && canWrite(address.area)
                ? item.feedbackPointId
                : undefined,
            addressId: address.id,
            decode: sameKind ? item.decode : decode,
          };
        }),
      });
    }
    setPicking(undefined);
  }

  const sideOpen =
    picking !== undefined || (point && pointAddress) !== undefined;
  function closeSide() {
    setPicking(undefined);
    setSelectedPoint(undefined);
  }

  const lastModule = data.addresses.find(
    (item) => item.id === points.at(-1)?.addressId,
  )?.moduleId;

  return (
    <div className="equipment-step">
      <div className="equipment-layout" data-editing>
        <aside className="panel equipment-list" aria-label="設備清單">
          <div className="equipment-list-head">
            <h3>設備（{equipmentList.length}）</h3>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setCopying(false);
                setAdding(true);
              }}
            >
              ＋ 新增設備
            </button>
          </div>
          <div className="equipment-filters">
            <select
              aria-label="篩選子系統"
              value={subsystemFilter}
              onChange={(event) => {
                setSubsystemFilter(event.target.value);
                setFloorFilter('all');
              }}
            >
              <option value="all">全部子系統</option>
              {site.enabledSubsystems.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              aria-label="篩選樓層"
              value={floorFilter}
              onChange={(event) => setFloorFilter(event.target.value)}
            >
              <option value="all">全部樓層</option>
              {[...filterFloors].reverse().map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          {copying && equipment && !adding && (
            <EquipmentCopyForm
              key={equipment.id}
              equipment={equipment}
              data={data}
              onCancel={() => setCopying(false)}
              onCopied={(next, id) => {
                onChange(next);
                setCopying(false);
                selectEquipment(id);
              }}
            />
          )}
          {adding && (
            <NewEquipmentForm
              defaultSubsystem={
                subsystemFilter === 'all' ? undefined : subsystemFilter
              }
              defaultFloor={floorFilter === 'all' ? undefined : floorFilter}
              onCancel={() => setAdding(false)}
              onCreate={(values) => {
                const id = crypto.randomUUID();
                onChange({
                  ...data,
                  equipment: [
                    ...data.equipment,
                    {
                      id,
                      ...values,
                      icon: defaultEquipmentIcon(values.subsystemId),
                    },
                  ],
                });
                setAdding(false);
                selectEquipment(id);
              }}
            />
          )}
          <ul>
            {equipmentList.length === 0 && (
              <li className="hint">沒有符合的設備。</li>
            )}
            {equipmentList.map((item) => {
              const count = data.points.filter(
                (p) => p.equipmentId === item.id,
              ).length;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={item.id === selected ? 'true' : undefined}
                    onClick={() => selectEquipment(item.id)}
                  >
                    <strong>{item.name}</strong>
                    <small>
                      {site.subsystemName(item.subsystemId)}｜
                      {site.floorName(item.floorId)}｜{count} 點
                    </small>
                    <StatusBadge status={equipmentStatus(item.id, data)} />
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {equipment ? (
          <section className="panel equipment-detail" aria-label="設備點位">
            <div className="equipment-summary">
              <div className="equipment-head">
                <label>
                  設備名稱
                  <input
                    value={equipment.name}
                    onChange={(event) =>
                      updateEquipment({ name: event.target.value })
                    }
                  />
                </label>
                <label>
                  子系統
                  <select
                    value={equipment.subsystemId}
                    onChange={(event) =>
                      updateEquipment({
                        subsystemId: event.target.value,
                        floorId:
                          site.floorsOf(event.target.value)[0]?.id ??
                          equipment.floorId,
                      })
                    }
                  >
                    {site.enabledSubsystems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  樓層
                  <select
                    value={equipment.floorId}
                    onChange={(event) =>
                      updateEquipment({ floorId: event.target.value })
                    }
                  >
                    {[...site.floorsOf(equipment.subsystemId)]
                      .reverse()
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    if (
                      !window.confirm(
                        `確定刪除「${equipment.name}」及其 ${points.length} 個點位？通訊位址會保留為未使用。`,
                      )
                    )
                      return;
                    onChange({
                      ...data,
                      equipment: data.equipment.filter(
                        (item) => item.id !== equipment.id,
                      ),
                      points: data.points.filter(
                        (item) => item.equipmentId !== equipment.id,
                      ),
                    });
                    // 改選清單中的下一台設備，維持版面
                    const rest = equipmentList.filter(
                      (item) => item.id !== equipment.id,
                    );
                    const index = equipmentList.findIndex(
                      (item) => item.id === equipment.id,
                    );
                    selectEquipment(
                      (rest[Math.min(index, rest.length - 1)] ?? rest[0])?.id,
                    );
                  }}
                >
                  刪除設備
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setCopying(true);
                  }}
                >
                  複製設備
                </button>
              </div>

              <div className="equipment-display">
                <IconPicker
                  label="設備圖示"
                  value={equipment.icon}
                  fallback={defaultEquipmentIcon(equipment.subsystemId)}
                  onChange={(icon) => updateEquipment({ icon })}
                />
                <label>
                  狀態點位
                  <select
                    value={equipment.runPointId ?? ''}
                    onChange={(event) =>
                      updateEquipment({
                        runPointId: event.target.value || undefined,
                      })
                    }
                  >
                    <option value="">（無，圖示固定顯示停止）</option>
                    {points
                      .filter(
                        (item) =>
                          !item.writable &&
                          (item.decode.kind === 'bit' ||
                            item.decode.kind === 'registerBit' ||
                            item.decode.kind === 'bitPair'),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.pointName || '（未命名）'}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="detail-main">
              <div className="detail-points">
                <div className="address-table-scroll">
                  <table className="address-table assignment-table">
                    <thead>
                      <tr>
                        <th scope="col">點位</th>
                        <th scope="col">通訊位址</th>
                        <th scope="col">讀寫</th>
                        <th scope="col">警報</th>
                        <th scope="col">模擬</th>
                        <th scope="col">
                          <span className="visually-hidden">操作</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {points.length === 0 && (
                        <tr>
                          <td colSpan={6}>
                            尚未綁定點位，請按「＋ 綁定點位」。
                          </td>
                        </tr>
                      )}
                      {points.map((item) => {
                        const address = data.addresses.find(
                          (a) => a.id === item.addressId,
                        );
                        const module = data.modules.find(
                          (m) => m.id === address?.moduleId,
                        );
                        const problem = pointProblem(item, data);
                        return (
                          <tr
                            key={item.id}
                            aria-selected={item.id === selectedPoint}
                            onClick={() => {
                              setSelectedPoint(item.id);
                              setPicking(undefined);
                            }}
                          >
                            <th scope="row">
                              <button type="button" className="link-button">
                                {item.pointName || '（未命名）'}
                              </button>
                              <small className="point-sub">
                                {stateText(item)}
                              </small>
                            </th>
                            <td
                              className="address-cell"
                              title={decodeSummary(item.decode, data)}
                            >
                              <strong className="address-ref">
                                {rangeLabel(item, data)}
                              </strong>
                              <small className="point-sub">
                                {module?.name}
                              </small>
                              {!module?.online && (
                                <span className="lost"> ✕ 中斷</span>
                              )}
                              {problem && (
                                <span className="lost" title={problem}>
                                  {' '}
                                  ⚠
                                </span>
                              )}
                            </td>
                            <td
                              title={
                                item.writable
                                  ? accessSummary(item, data)
                                  : undefined
                              }
                            >
                              {item.writable ? '控制' : '唯讀'}
                            </td>
                            <td title={alarmSummary(item) || undefined}>
                              {alarmLevelOf(item) && (
                                <span
                                  className="alarm-badge"
                                  data-level={alarmLevelOf(item)}
                                >
                                  ⚠ {alarmLevelOf(item)}
                                </span>
                              )}
                            </td>
                            <td onClick={(event) => event.stopPropagation()}>
                              <SimCell
                                point={item}
                                sim={sim}
                                moduleOnline={module?.online ?? false}
                                armed={isArmed(item, sim)}
                                onChange={(entry) =>
                                  setSim({
                                    ...sim,
                                    [item.id]: { ...sim[item.id], ...entry },
                                  })
                                }
                                onReset={() => {
                                  const next = { ...sim };
                                  delete next[item.id];
                                  setSim(next);
                                }}
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="row-remove"
                                aria-label={`移除點位 ${item.pointName || '（未命名）'}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  if (
                                    !window.confirm(
                                      removeConfirmText(data, item),
                                    )
                                  )
                                    return;
                                  onChange(removePoint(data, item.id));
                                  if (selectedPoint === item.id)
                                    setSelectedPoint(undefined);
                                }}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="bind-point">
                  <button
                    type="button"

                    className="link-button add-point-button"

                    disabled={picking?.mode === 'add'}

                    onClick={() => {
                      setPicking({ mode: 'add' });

                      setSelectedPoint(undefined);
                    }}
                  >
                    ＋ 綁定點位
                  </button>

                  <span className="hint">
                    從 ② 建好的通訊位址挑選，綁定為此設備的點位。
                  </span>
                </div>
              </div>
              <EquipmentPreview
                equipment={equipment}
                data={data}
                sim={sim}
                onArm={(pointId, armed) =>
                  setSim({ ...sim, [pointId]: { ...sim[pointId], armed } })
                }
              />
            </div>
          </section>
        ) : (
          <section className="panel">
            <p className="hint">請從左側選擇設備，或新增設備。</p>
          </section>
        )}
        <aside
          className="panel side-editor"
          aria-label="點位設定"
          data-empty={sideOpen ? undefined : true}
        >
          <div className="side-editor-head">
            {sideOpen && (
              <button
                type="button"
                aria-label="關閉點位設定，回到設備清單"
                onClick={closeSide}
              >
                ✕ 關閉
              </button>
            )}
            <strong>{equipment?.name ?? '點位設定'}</strong>
          </div>
          {!sideOpen && (
            <p className="hint side-editor-empty">
              {equipment
                ? '點選點位表中的點位，即可在這裡設定通訊位址、解碼、讀寫與警報；按「＋ 綁定點位」可從通訊位址挑選並綁定新的點位。'
                : '請先從左側選擇或新增設備。'}
            </p>
          )}
          {picking && equipment && (
            <AddressPicker
              data={data}
              initialModule={
                picking.mode === 'replace' ? pointAddress?.moduleId : lastModule
              }
              title={
                picking.mode === 'add'
                  ? `為「${equipment.name}」綁定點位：選擇通訊位址`
                  : '更換通訊位址'
              }
              onPick={pick}
              onCancel={() => setPicking(undefined)}
            />
          )}

          {point && pointAddress && !picking && (
            <PointEditor
              key={point.id}
              point={point}
              address={pointAddress}
              data={data}
              onChange={onChange}
              onRemoved={() => setSelectedPoint(undefined)}
              onChangeAddress={() =>
                setPicking({ mode: 'replace', pointId: point.id })
              }
            />
          )}
          {point && pointAddress && !picking && (
            <button
              type="button"
              className="link-button"
              onClick={() => onCheckAddress(pointAddress.id)}
            >
              在位址檢查中查看此位址
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}

function stateText(point: IoPoint) {
  const bits = bitLabel(point.decode);
  if (point.decode.kind === 'codeMap' || point.decode.kind === 'bitField') {
    const codes = point.decode.codes
      .map((row) => `${codeLabel(row.code, radixOf(point.decode))}=${row.text}`)
      .join('、');
    return [point.decode.kind === 'bitField' ? bits : '', codes || point.unit]
      .filter(Boolean)
      .join('｜');
  }
  const states = multiStates(point);
  if (states) return states.map((row) => row.text).join('／');
  if (point.decode.kind === 'number') return point.unit;
  return `${point.offText}／${point.onText}`;
}

function NewEquipmentForm({
  defaultSubsystem,
  defaultFloor,
  onCreate,
  onCancel,
}: {
  defaultSubsystem?: string;
  defaultFloor?: string;
  onCreate: (values: {
    name: string;
    subsystemId: string;
    floorId: string;
  }) => void;
  onCancel: () => void;
}) {
  const site = siteInfo();
  const [subsystemId, setSubsystemId] = useState(
    defaultSubsystem ?? site.enabledSubsystems[0]?.id ?? '',
  );
  const floors = site.floorsOf(subsystemId);
  const [floorId, setFloorId] = useState(defaultFloor ?? floors[0]?.id ?? '');
  const [name, setName] = useState('');
  const validFloor = floors.some((item) => item.id === floorId);

  return (
    <form
      className="new-equipment"
      aria-label="新增設備"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim() && subsystemId && validFloor)
          onCreate({ name: name.trim(), subsystemId, floorId });
      }}
    >
      <label>
        子系統
        <select
          value={subsystemId}
          onChange={(event) => {
            setSubsystemId(event.target.value);
            setFloorId(site.floorsOf(event.target.value)[0]?.id ?? '');
          }}
        >
          {site.enabledSubsystems.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        樓層
        <select
          value={validFloor ? floorId : ''}
          onChange={(event) => setFloorId(event.target.value)}
        >
          {floors.length === 0 && (
            <option value="">此子系統尚未配置樓層</option>
          )}
          {[...floors].reverse().map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        設備名稱
        <input
          value={name}
          placeholder="例如 空調箱 AHU-02"
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="new-equipment-actions">
        <button
          className="primary"
          disabled={name.trim() === '' || !validFloor}
        >
          建立設備
        </button>
        <button type="button" onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  );
}
