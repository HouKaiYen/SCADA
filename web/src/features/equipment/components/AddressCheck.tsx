import { useState } from 'react';
import {
  addressRef,
  sortAddresses,
  ModuleOptions,
} from '@/features/communication';
import { indexById } from '../model/equipment-index';
import { bitLabel, pointProblem } from '../model/point-decoding';
import { pointsOnAddress, sourceUsers } from '../model/point-usage';
import { type EquipmentData } from '../model/equipment';
import { AddressEditor } from './AddressEditor';
import type { PointLinks } from '../model/point-links';
import { nameOrUnnamed } from '@/shared/lib';
import './equipment.css';

/** ③ 的輔助檢視：依通訊位址檢查使用情形、衝突與未分配，也可直接分配。 */
export function AddressCheck({
  data,
  onChange,
  initialAddress,
  links,
}: {
  data: EquipmentData;
  onChange: (next: EquipmentData) => void;
  initialAddress?: string;
  links: PointLinks;
}) {
  const [moduleFilter, setModuleFilter] = useState('all');
  const [unusedOnly, setUnusedOnly] = useState(false);
  const [selected, setSelected] = useState(initialAddress);
  const [selectedPoint, setSelectedPoint] = useState<string | undefined>(
    () =>
      data.points.find((item) => item.addressId === initialAddress)?.id ?? '',
  );
  const modulesById = indexById(data.modules);
  const equipmentById = indexById(data.equipment);
  const moduleOrder = new Map(
    data.modules.map((item, index) => [item.id, index]),
  );
  const addresses = sortAddresses(
    data.addresses.filter(
      (item) =>
        (moduleFilter === 'all' || item.moduleId === moduleFilter) &&
        (!unusedOnly ||
          (pointsOnAddress(item.id, data).length === 0 &&
            sourceUsers(item.id, data).length === 0)),
    ),
  ).sort(
    (a, b) =>
      (moduleOrder.get(a.moduleId) ?? -1) - (moduleOrder.get(b.moduleId) ?? -1),
  );
  const current = indexById(data.addresses).get(selected ?? '');

  function select(addressId: string) {
    setSelected(addressId);
    setSelectedPoint(
      data.points.find((item) => item.addressId === addressId)?.id ?? '',
    );
  }

  return (
    <div className="assignment-layout">
      <section className="panel" aria-label="通訊位址">
        <div className="assignment-filters">
          <label>
            通訊模組
            <select
              value={moduleFilter}
              onChange={(event) => setModuleFilter(event.target.value)}
            >
              <option value="all">全部模組</option>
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
        <div className="address-table-scroll tall">
          <table className="address-table assignment-table">
            <thead>
              <tr>
                <th scope="col">模組</th>
                <th scope="col">位址</th>
                <th scope="col">備註</th>
                <th scope="col">設備｜點位</th>
              </tr>
            </thead>
            <tbody>
              {addresses.length === 0 && (
                <tr>
                  <td colSpan={4}>
                    沒有符合的位址。通訊位址與 BACnet 物件請在 ② 通訊連線建立。
                  </td>
                </tr>
              )}
              {addresses.map((item) => {
                const points = pointsOnAddress(item.id, data);
                const sources = sourceUsers(item.id, data);
                return (
                  <tr
                    key={item.id}
                    aria-selected={item.id === selected}
                    onClick={() => select(item.id)}
                  >
                    <td>{modulesById.get(item.moduleId)?.name}</td>
                    <th scope="row">
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => select(item.id)}
                      >
                        {addressRef(item)}
                      </button>
                    </th>
                    <td>{item.note}</td>
                    <td>
                      {points.length === 0 && sources.length === 0 ? (
                        <span className="unassigned">未使用</span>
                      ) : (
                        points
                          .map((point) => {
                            const equipment = equipmentById.get(
                              point.equipmentId,
                            );
                            const tail =
                              point.addressId !== item.id
                                ? '（後續字組）'
                                : bitLabel(point.decode)
                                  ? `（${bitLabel(point.decode)}）`
                                  : '';
                            const warn = pointProblem(point, data) ? ' ⚠' : '';
                            return `${equipment?.name}｜${nameOrUnnamed(point.pointName)}${tail}${warn}`;
                          })
                          .concat(
                            sources.map(
                              ({ point, role }) =>
                                `${point.pointName} 的${role}`,
                            ),
                          )
                          .join('、')
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <section className="panel assignment-editor" aria-label="位址分配">
        {current ? (
          <AddressEditor
            links={links}
            key={current.id}
            address={current}
            data={data}
            selectedPoint={selectedPoint}
            onSelectPoint={setSelectedPoint}
            onChange={onChange}
          />
        ) : (
          <p className="hint">
            點選左側位址，設定它屬於哪台設備、代表什麼狀態或數值，以及警報。
          </p>
        )}
      </section>
    </div>
  );
}
