import { useState } from 'react';
import {
  objectTypeOf,
  addressRef,
  isBacnet,
  isRegister,
  sortAddresses,
  type Address,
  ModuleOptions,
} from '@/features/communication';
import {
  bitLabel,
  pointsOnAddress,
  sourceUsers,
  type Decoding,
  type EquipmentData,
} from '@/features/equipment/model/equipment';
import { decodeKinds } from '@/features/equipment/model/point-shared';
import '../equipment.css';

/** 從 ② 建好的通訊位址挑選點位來源；預設只顯示未使用的位址。 */
export function AddressPicker({
  data,
  initialModule,
  title,
  onPick,
  onCancel,
}: {
  data: EquipmentData;
  initialModule?: string;
  title: string;
  /** kind 為暫存器的解碼方式；位元位址與 BACnet 物件由位址決定 */
  onPick: (address: Address, kind: Decoding['kind']) => void;
  onCancel: () => void;
}) {
  const [moduleId, setModuleId] = useState(
    initialModule ?? data.modules[0]?.id ?? '',
  );
  const [unusedOnly, setUnusedOnly] = useState(true);
  const [kind, setKind] = useState<Decoding['kind']>('number');
  const bacnet = data.modules.some(
    (item) => item.id === moduleId && isBacnet(item),
  );
  const noun = bacnet ? '物件' : '位址';
  const addresses = sortAddresses(
    data.addresses.filter((item) => item.moduleId === moduleId),
  );
  const usage = (address: Address) => {
    const points = pointsOnAddress(address.id, data).map((point) => {
      const owner = data.equipment.find((e) => e.id === point.equipmentId);
      const bit = bitLabel(point.decode) ? `（${bitLabel(point.decode)}）` : '';
      return `${owner?.name ?? ''}｜${point.pointName}${bit}`;
    });
    const sources = sourceUsers(address.id, data).map(
      ({ point, role }) => `${point.pointName} 的${role}`,
    );
    return [...points, ...sources];
  };
  const visible = addresses.filter(
    (item) => !unusedOnly || usage(item).length === 0,
  );
  const hasRegisters = addresses.some((item) => isRegister(item.area));

  return (
    <div className="address-picker" role="dialog" aria-label={title}>
      <div className="picker-head">
        <h4>{title}</h4>
        <button type="button" onClick={onCancel}>
          取消
        </button>
      </div>
      <div className="assignment-filters">
        <label>
          通訊模組
          <select
            value={moduleId}
            onChange={(event) => setModuleId(event.target.value)}
          >
            <ModuleOptions modules={data.modules} />
          </select>
        </label>
        {hasRegisters && (
          <label>
            暫存器解碼方式
            <select
              value={kind}
              onChange={(event) =>
                setKind(event.target.value as Decoding['kind'])
              }
            >
              {decodeKinds.map((item) => (
                <option key={item.kind} value={item.kind}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="check-row">
          <input
            type="checkbox"
            checked={unusedOnly}
            onChange={(event) => setUnusedOnly(event.target.checked)}
          />
          只顯示未使用
        </label>
      </div>
      <div className="address-table-scroll">
        <table className="address-table">
          <thead>
            <tr>
              <th scope="col">{noun}</th>
              <th scope="col">備註</th>
              <th scope="col">使用情形</th>
              <th scope="col">
                <span className="visually-hidden">選擇</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.length === 0 && (
              <tr>
                <td colSpan={4}>
                  {addresses.length === 0
                    ? `尚未建立${noun}，請先到 ② 通訊連線建立。`
                    : `沒有未使用的${noun}。`}
                </td>
              </tr>
            )}
            {visible.map((item) => {
              const used = usage(item);
              const taken = !isRegister(item.area) && used.length > 0;
              return (
                <tr key={item.id}>
                  <th scope="row">
                    {addressRef(item)}
                    {bacnet && (
                      <small className="point-sub">
                        {objectTypeOf(item.area)?.name}
                      </small>
                    )}
                  </th>
                  <td>{item.note}</td>
                  <td>
                    {used.length ? (
                      used.join('、')
                    ) : (
                      <span className="unassigned">未使用</span>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      disabled={taken}
                      title={taken ? `此${noun}已被使用` : undefined}
                      onClick={() => onPick(item, kind)}
                    >
                      選擇
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {hasRegisters && (
        <p className="hint">
          暫存器可拆成多個位元點位，因此已使用的暫存器仍可選擇（例如同一個狀態字組的不同位元）。
        </p>
      )}
    </div>
  );
}
