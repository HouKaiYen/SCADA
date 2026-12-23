import {
  moduleSource,
  loadConnections,
  type Address,
} from '@/features/communication';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { sessionQuery } from '@/features/auth';
import { LightingEquipmentPreview } from '@/features/lighting';
import { StatusBadge } from '@/shared/ui';
import {
  refreshAlarmTexts,
  AddressPicker,
  EquipmentCopyForm,
  codeLabel,
  EquipmentPreview,
  EquipmentPagesField,
  PointPagesField,
  firePanelTypes,
  isFirePanel,
  IconPicker,
  LightingSlots,
  bindSlot,
  lightingSlotLabel,
  slotBindProblem,
  slotPoint,
  unbindSlot,
  withSlots,
  type LightingSlot,
  defaultEquipmentIcon,
  accessSummary,
  alarmLevelOf,
  alarmSummary,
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
  replaceAddress,
  rangeLabel,
  type Decoding,
  type EquipmentData,
  type Point,
  chooseMeterAddress,
  energySubsystem,
  pointRows,
  toggleMeterItem,
  type MeterItem,
  MeterFields,
  MeterAddressSelect,
  MeterItemCheck,
  NewEquipmentDialog,
  canPin,
  isPinned,
  PointEditor,
  EditLockNotice,
  takeOverEditLock,
  useEditClaim,
  useEditLocks,
  rejectedText,
  useSyncStatus,
  decodeFor,
  siteInfo,
  SimCell,
  hasOnOff,
  isArmed,
  type Simulation,
} from '@/features/equipment';
import { boardPlacement, pointLinks } from './point-links';
import { MeterPreview } from '@/features/energy';
import { SubsystemSelect, hasPages } from '@/features/subsystems';

type Picking =
  | { mode: 'add' }
  | { mode: 'replace'; pointId: string }
  /** 為照明設備的功能格綁定位址；格子已有點位時為更換位址 */
  | { mode: 'slot'; slot: LightingSlot };

/** 照明設備的「其他點位」收合在功能格下方；其他子系統直接顯示。 */
function OtherPoints({
  grouped,
  count,
  children,
}: {
  grouped: boolean;
  count: number;
  children: ReactNode;
}) {
  if (!grouped) return <>{children}</>;
  return (
    <details className="other-points" open={count > 0}>
      <summary>其他點位（{count}）：例如故障、過載警報</summary>
      {children}
    </details>
  );
}

/** ③ 主要流程：依子系統與頁面建立設備，在設備底下挑選通訊位址綁定為點位。 */
/** 刪除點位時一併說明受影響的排程與連動。 */
const withUsage = (text: string, pointId: string) => {
  const warning = pointLinks.usageWarning(pointId, 'any', '刪除');
  return warning
    ? `${text}
${warning}`
    : text;
};

export function EquipmentSection({
  data,
  initialEquipment,
  initialPoint,
  onChange: changeData,
  onCheckAddress,
}: {
  data: EquipmentData;
  /** 進入時開啟的設備；不存在時開啟第一台 */
  initialEquipment?: string;
  /** 進入時開啟設定的點位 */
  initialPoint?: string;
  onChange: (next: EquipmentData) => void;
  onCheckAddress: (addressId: string) => void;
}) {
  const site = siteInfo();
  // 點位位址顯示模組所在的連線（IP 或序列埠）與 Slave ID
  const [connections] = useState(loadConnections);
  const [subsystemFilter, setSubsystemFilter] = useState('all');
  const [floorFilter, setFloorFilter] = useState('all');
  const [selected, setSelected] = useState<string | undefined>(
    () =>
      (
        data.equipment.find((item) => item.id === initialEquipment) ??
        data.equipment[0]
      )?.id,
  );
  const [selectedPoint, setSelectedPoint] = useState(initialPoint);
  const syncProblems = useSyncStatus().problems;
  // 他人正在編輯這台設備時唯讀：所有修改一律不送出，編輯區的控制項也停用
  const { state: claim, recheck } = useEditClaim(selected);
  const locked = claim.status === 'blocked';
  const onChange = locked ? ignoreChange : changeData;
  const session = useQuery(sessionQuery);
  const locks = useEditLocks().data ?? [];
  const [picking, setPicking] = useState<Picking>();
  const [slotMessage, setSlotMessage] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [copying, setCopying] = useState(false);
  const [sim, setSim] = useState<Simulation>({});

  const filterFloors =
    subsystemFilter === 'all' ? site.pages : site.pagesOf(subsystemFilter);
  const equipmentList = data.equipment.filter(
    (item) =>
      (subsystemFilter === 'all' || item.subsystemId === subsystemFilter) &&
      (floorFilter === 'all' || item.pageId === floorFilter),
  );
  const equipment = data.equipment.find((item) => item.id === selected);
  const points = data.points.filter((item) => item.equipmentId === selected);
  const point = points.find((item) => item.id === selectedPoint);
  const pointAddress = data.addresses.find(
    (item) => item.id === point?.addressId,
  );

  /** 他人（含自己的另一個分頁）正在編輯某台設備時的編輯者。 */
  const editorOf = (id: string) =>
    locks.find((item) => item.equipmentId === id && !item.mine)?.user;

  function selectEquipment(id: string | undefined) {
    setSelected(id);
    setSelectedPoint(undefined);
    setPicking(undefined);
    setSlotMessage(undefined);
    setSim({});
  }

  function updateEquipment(values: Partial<(typeof data.equipment)[number]>) {
    if (!equipment) return;
    const next = { ...equipment, ...values };
    const placeOf = (item: typeof equipment) => ({
      floor: site.pageName(item.pageId),
      subsystemId: item.subsystemId,
      equipmentName: item.name,
    });
    // 仍為預設值的警報文字跟著設備名稱與頁面更新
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

  /** 挑選位址即綁定；暫存器先當數值，解碼方式綁定後再到點位設定修改 */
  function pick(address: Address, kind: Decoding['kind'] = 'number') {
    if (!equipment || !picking) return;
    if (picking.mode === 'slot') {
      const problem = slotBindProblem(picking.slot, address);
      if (problem) {
        setSlotMessage(problem);
        return;
      }
      const next = bindSlot(data, equipment, picking.slot, address);
      onChange(next);
      const placed = next.equipment.find((item) => item.id === equipment.id);
      setSelectedPoint(
        placed && slotPoint(placed, next.points, picking.slot)?.id,
      );
      setSlotMessage(undefined);
      setPicking(undefined);
      return;
    }
    const decode = placeBits(
      decodeFor(address.area, kind),
      data.points,
      address.id,
    );
    if (picking.mode === 'add') {
      const created = newPoint(address, equipment.id, decode);
      onChange({ ...data, points: [...data.points, created] });
      setSelectedPoint(created.id);
    } else {
      onChange({
        ...data,
        points: data.points.map((item) =>
          item.id === picking.pointId
            ? replaceAddress(item, address, decode)
            : item,
        ),
      });
    }
    setPicking(undefined);
  }

  function toggleItem(item: MeterItem, shown: boolean) {
    if (!equipment) return;
    const bound = points.find((entry) => entry.meterItem === item.key);
    if (
      !shown &&
      bound &&
      !window.confirm(withUsage(removeConfirmText(data, bound), bound.id))
    )
      return;
    onChange(toggleMeterItem(data, equipment, item.key, shown));
    if (!shown && bound?.id === selectedPoint) setSelectedPoint(undefined);
  }

  const isMeter = equipment?.subsystemId === energySubsystem;
  const isLighting = equipment?.subsystemId === 'lighting';
  // 照明設備的四個功能格各綁一個點位，不再列在「其他點位」
  const slotPointIds = new Set(
    equipment && isLighting
      ? (['switch', 'status', 'dimmer', 'colorTemp'] as const).flatMap(
          (slot) => {
            const bound = slotPoint(withSlots(equipment, points), points, slot);
            return bound ? [bound.id] : [];
          },
        )
      : [],
  );
  const rows = (equipment ? pointRows(equipment, points) : []).filter(
    (row) => !(row.point && slotPointIds.has(row.point.id)),
  );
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
            <SubsystemSelect
              aria-label="篩選子系統"
              items={site.enabledSubsystems}
              allLabel="全部子系統"
              value={subsystemFilter}
              onSelect={(id) => {
                setSubsystemFilter(id);
                setFloorFilter('all');
              }}
            />
            <select
              aria-label="篩選頁面"
              value={floorFilter}
              onChange={(event) => setFloorFilter(event.target.value)}
            >
              <option value="all">全部頁面</option>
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
            <NewEquipmentDialog
              data={data}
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
                      icon:
                        values.meter?.kind === 'water'
                          ? 'waterMeter'
                          : defaultEquipmentIcon(values.subsystemId),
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
                      {item.pageId && `${site.pageName(item.pageId)}｜`}
                      {count} 點
                    </small>
                    <StatusBadge status={equipmentStatus(item.id, data)} />
                    {editorOf(item.id) && (
                      <small className="edit-lock-badge">
                        {editorOf(item.id)}編輯中
                      </small>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        {equipment ? (
          <section className="panel equipment-detail" aria-label="設備點位">
            <EditLockNotice
              state={claim}
              ownName={session.data?.username}
              canTakeOver={session.data?.manageRoles === true}
              onTakeOver={() =>
                void takeOverEditLock(equipment.id).then(recheck, recheck)
              }
            />
            <fieldset className="lock-scope" disabled={locked}>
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
                    <SubsystemSelect
                      items={site.enabledSubsystems}
                      value={equipment.subsystemId}
                      onSelect={(subsystemId) =>
                        updateEquipment({
                          subsystemId,
                          pageId: hasPages(subsystemId)
                            ? (site.pagesOf(subsystemId)[0]?.id ??
                              equipment.pageId)
                            : '',
                        })
                      }
                    />
                  </label>
                  {hasPages(equipment.subsystemId) && (
                    <label>
                      頁面
                      <select
                        value={equipment.pageId}
                        onChange={(event) =>
                          updateEquipment({ pageId: event.target.value })
                        }
                      >
                        {[...site.pagesOf(equipment.subsystemId)]
                          .reverse()
                          .map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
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

                {!isMeter && (
                  <div className="equipment-display">
                    <IconPicker
                      label="設備圖示"
                      value={equipment.icon}
                      fallback={defaultEquipmentIcon(equipment.subsystemId)}
                      onChange={(icon) => updateEquipment({ icon })}
                    />
                    {!isLighting && (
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
                                (item.decode.kind === 'bitPair' ||
                                  hasOnOff(item)),
                            )
                            .map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.pointName || '（未命名）'}
                              </option>
                            ))}
                        </select>
                      </label>
                    )}
                    {equipment.subsystemId === 'fire' && (
                      <label>
                        類型
                        <select
                          value={isFirePanel(equipment) ? 'panel' : 'equipment'}
                          onChange={(event) =>
                            updateEquipment({
                              firePanel: event.target.value === 'panel',
                            })
                          }
                        >
                          {firePanelTypes.map(({ value, label }) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {canPin(equipment) && (
                      <label className="equipment-pin">
                        <input
                          type="checkbox"
                          checked={isPinned(equipment)}
                          onChange={(event) =>
                            updateEquipment({
                              pinned: event.target.checked,
                            })
                          }
                        />
                        <span>
                          顯示在平面圖旁
                          <small>監控頁右側固定顯示這張卡片</small>
                        </span>
                      </label>
                    )}
                  </div>
                )}
                <EquipmentPagesField
                  key={equipment.id}
                  equipment={equipment}
                  onPlacementsChange={(placements) =>
                    updateEquipment({ placements })
                  }
                  boardPlacement={boardPlacement}
                />
                {pointLinks.alarmTargetField({ equipment, data, onChange })}
              </div>

              <div className="detail-main">
                <div className="detail-points">
                  {isMeter && (
                    <MeterFields
                      equipment={equipment}
                      data={data}
                      onChange={(meter) =>
                        updateEquipment({
                          meter,
                          icon: meter.kind === 'water' ? 'waterMeter' : 'meter',
                        })
                      }
                    />
                  )}
                  {isLighting && (
                    <LightingSlots
                      equipment={equipment}
                      data={data}
                      selectedPointId={selectedPoint}
                      message={slotMessage}
                      onBind={(slot) => {
                        setSlotMessage(undefined);
                        setPicking({ mode: 'slot', slot });
                        setSelectedPoint(undefined);
                      }}
                      onUnbind={(slot) => {
                        const bound = slotPoint(
                          withSlots(equipment, points),
                          points,
                          slot,
                        );
                        if (
                          bound &&
                          !window.confirm(
                            withUsage(removeConfirmText(data, bound), bound.id),
                          )
                        )
                          return;
                        onChange(unbindSlot(data, equipment, slot));
                        if (bound?.id === selectedPoint)
                          setSelectedPoint(undefined);
                      }}
                      onSelect={(id) => {
                        setSelectedPoint(id);
                        setPicking(undefined);
                      }}
                      onChange={updateEquipment}
                    />
                  )}
                  <OtherPoints grouped={isLighting} count={rows.length}>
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
                              {isMeter ? (
                                '顯示'
                              ) : (
                                <span className="visually-hidden">操作</span>
                              )}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.length === 0 && (
                            <tr>
                              <td colSpan={6}>
                                尚未綁定點位，請按「＋ 綁定點位」。
                              </td>
                            </tr>
                          )}
                          {rows.map((row) => {
                            const meterItem = row.item;
                            const shown = !row.item || row.shown;
                            const check = meterItem && (
                              <MeterItemCheck
                                item={meterItem}
                                shown={shown}
                                onChange={(next) => toggleItem(meterItem, next)}
                              />
                            );
                            const addressSelect = meterItem && (
                              <MeterAddressSelect
                                equipment={equipment}
                                item={meterItem}
                                data={data}
                                onChoose={(chosen) =>
                                  onChange(
                                    chooseMeterAddress(
                                      data,
                                      equipment,
                                      meterItem,
                                      chosen,
                                    ),
                                  )
                                }
                              />
                            );
                            if (!row.point)
                              return (
                                meterItem && (
                                  <tr
                                    key={meterItem.key}
                                    className="meter-row"
                                    data-off={!shown || undefined}
                                  >
                                    <th scope="row">
                                      {meterItem.label}
                                      <small className="point-sub">
                                        {meterItem.unit}
                                      </small>
                                    </th>
                                    <td colSpan={4}>
                                      {shown ? addressSelect : '不顯示'}
                                    </td>
                                    <td>{check}</td>
                                  </tr>
                                )
                              );
                            const item = row.point;
                            const address = data.addresses.find(
                              (a) => a.id === item.addressId,
                            );
                            const module = data.modules.find(
                              (m) => m.id === address?.moduleId,
                            );
                            const problem =
                              pointProblem(item, data) ||
                              rejectedText(item.id, syncProblems);
                            return (
                              <tr
                                key={item.id}
                                aria-selected={item.id === selectedPoint}
                                onClick={(event) => {
                                  if (isRowControl(event.target)) return;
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
                                  {addressSelect ?? (
                                    <strong className="address-ref">
                                      {rangeLabel(item, data)}
                                    </strong>
                                  )}
                                  <small className="point-sub">
                                    {moduleSource(module, connections)}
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
                                <td>
                                  <SimCell
                                    point={item}
                                    sim={sim}
                                    moduleOnline={module?.online ?? false}
                                    armed={isArmed(item, sim)}
                                    onChange={(entry) =>
                                      setSim({
                                        ...sim,
                                        [item.id]: {
                                          ...sim[item.id],
                                          ...entry,
                                        },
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
                                  {check ?? (
                                    <button
                                      type="button"
                                      className="row-remove"
                                      aria-label={`移除點位 ${item.pointName || '（未命名）'}`}
                                      onClick={() => {
                                        if (
                                          !window.confirm(
                                            withUsage(
                                              removeConfirmText(data, item),
                                              item.id,
                                            ),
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
                                  )}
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
                        從 ② 建好的通訊位址或 BACnet
                        物件挑選，綁定為此設備的點位。
                      </span>
                    </div>
                  </OtherPoints>
                </div>
                {isMeter ? (
                  <MeterPreview equipment={equipment} data={data} sim={sim} />
                ) : isLighting ? null : (
                  <EquipmentPreview
                    equipment={equipment}
                    data={data}
                    sim={sim}
                    onArm={(pointId, armed) =>
                      setSim({ ...sim, [pointId]: { ...sim[pointId], armed } })
                    }
                    onArrange={(cardRows) => updateEquipment({ cardRows })}
                    controlSummary={pointLinks.controlSummary}
                  />
                )}
                {isLighting && (
                  <LightingEquipmentPreview
                    key={equipment.id}
                    equipment={equipment}
                    data={data}
                    sim={sim}
                  />
                )}
              </div>
            </fieldset>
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
          <fieldset className="lock-scope" disabled={locked}>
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
                  picking.mode === 'replace'
                    ? pointAddress?.moduleId
                    : lastModule
                }
                title={
                  picking.mode === 'slot'
                    ? `為「${equipment.name}」綁定${lightingSlotLabel[picking.slot]}：選擇通訊位址`
                    : picking.mode === 'add'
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
                links={pointLinks}
              />
            )}
            {point && pointAddress && !picking && (
              <PointPagesField
                key={`pages-${point.id}`}
                point={point}
                boardPlacement={boardPlacement}
                onPlacementsChange={(placements) =>
                  onChange({
                    ...data,
                    points: data.points.map((item) =>
                      item.id === point.id ? { ...item, placements } : item,
                    ),
                  })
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
          </fieldset>
        </aside>
      </div>
    </div>
  );
}

const ignoreChange = () => undefined;

/** 點位列中有自己作用的控制項；點其餘位置（含空白處）都開啟點位設定。 */
const isRowControl = (target: EventTarget) =>
  target instanceof Element &&
  target.closest('button:not(.link-button), input, select, label') !== null;

function stateText(point: Point) {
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
  if (point.decode.kind === 'number' || point.decode.kind === 'analog')
    return point.unit;
  return `${point.offText}／${point.onText}`;
}
