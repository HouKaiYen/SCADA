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
import { indexById } from '@/features/equipment/model/equipment-index';
import { bitLabel } from '@/features/equipment/model/point-decoding';
import {
  pointsOnAddress,
  sourceUsers,
} from '@/features/equipment/model/point-usage';
import { type EquipmentData } from '@/features/equipment/model/equipment';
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
  /** 挑選位址即綁定；暫存器先當數值，解碼方式綁定後再到點位設定修改 */
  onPick: (address: Address) => void;
  onCancel: () => void;
}) {
  const [moduleId, setModuleId] = useState(
    initialModule ?? data.modules[0]?.id ?? '',
  );
  const [unusedOnly, setUnusedOnly] = useState(true);
  const bacnet = data.modules.some(
    (item) => item.id === moduleId && isBacnet(item),
  );
  const noun = bacnet ? '物件' : '位址';
  const addresses = sortAddresses(
    data.addresses.filter((item) => item.moduleId === moduleId),
  );
  const equipmentById = indexById(data.equipment);
  const usageOf = (address: Address) => {
    const points = pointsOnAddress(address.id, data).map((point) => {
      const owner = equipmentById.get(point.equipmentId);
      const bit = bitLabel(point.decode) ? `（${bitLabel(point.decode)}）` : '';
      return `${owner?.name ?? ''}｜${point.pointName}${bit}`;
    });
    const sources = sourceUsers(address.id, data).map(
      ({ point, role }) => `${point.pointName} 的${role}`,
    );
    return [...points, ...sources];
  };
  const hasRegisters = addresses.some((item) => isRegister(item.area));
  const rows = addresses
    .map((item) => ({ item, used: usageOf(item) }))
    .filter(({ used }) => !unusedOnly || used.length === 0);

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
              <th scope="col">使用情形</th>
              <th scope="col">
                <span className="visually-hidden">選擇</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={3}>
                  {addresses.length === 0
                    ? `尚未建立${noun}，請先到 ② 通訊連線建立。`
                    : `沒有未使用的${noun}。`}
                </td>
              </tr>
            )}
            {rows.map(({ item, used }) => {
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
                    {item.note && (
                      <small className="point-sub">{item.note}</small>
                    )}
                  </th>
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
                      onClick={() => onPick(item)}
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
