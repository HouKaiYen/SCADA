import { useState } from 'react';
import {
  objectTypeOf,
  addressRef,
  isRegister,
  sortAddresses,
  type Address,
  ModuleOptions,
} from '@/features/communication';
import {
  bitLabel,
  newPoint,
  placeBits,
  pointProblem,
  pointsOnAddress,
  rangeLabel,
  sourceUsers,
  type Decoding,
  type EquipmentData,
} from '../model/equipment';
import { PointEditor } from './point-editor/PointEditor';
import { decodeFor, decodeKinds } from '../model/point-shared';
import type { PointLinks } from '../model/point-links';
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
  const moduleOrder = (id: string) =>
    data.modules.findIndex((item) => item.id === id);
  const addresses = sortAddresses(
    data.addresses.filter(
      (item) =>
        (moduleFilter === 'all' || item.moduleId === moduleFilter) &&
        (!unusedOnly ||
          (pointsOnAddress(item.id, data).length === 0 &&
            sourceUsers(item.id, data).length === 0)),
    ),
  ).sort((a, b) => moduleOrder(a.moduleId) - moduleOrder(b.moduleId));
  const current = data.addresses.find((item) => item.id === selected);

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
                    <td>
                      {data.modules.find((m) => m.id === item.moduleId)?.name}
                    </td>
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
                            const equipment = data.equipment.find(
                              (e) => e.id === point.equipmentId,
                            );
                            const tail =
                              point.addressId !== item.id
                                ? '（後續字組）'
                                : bitLabel(point.decode)
                                  ? `（${bitLabel(point.decode)}）`
                                  : '';
                            const warn = pointProblem(point, data) ? ' ⚠' : '';
                            return `${equipment?.name}｜${point.pointName || '（未命名）'}${tail}${warn}`;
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

function AddressEditor({
  address,
  data,
  selectedPoint,
  onSelectPoint,
  onChange,
  links,
}: {
  address: Address;
  data: EquipmentData;
  selectedPoint?: string;
  onSelectPoint: (id?: string) => void;
  onChange: (next: EquipmentData) => void;
  links: PointLinks;
}) {
  const register = isRegister(address.area);
  const own = data.points.filter((item) => item.addressId === address.id);
  const covering = pointsOnAddress(address.id, data).filter(
    (item) => item.addressId !== address.id,
  );
  const point = own.find((item) => item.id === selectedPoint);
  const module = data.modules.find((item) => item.id === address.moduleId);
  const canAdd = covering.length === 0 && (register || own.length === 0);

  function addPoint(kind: Decoding['kind']) {
    const equipmentId = point?.equipmentId ?? data.equipment[0]?.id;
    if (!equipmentId) return;
    const decode = placeBits(decodeFor(address.area, kind), own, address.id);
    const created = newPoint(address, equipmentId, decode);
    onChange({ ...data, points: [...data.points, created] });
    onSelectPoint(created.id);
  }

  return (
    <div className="editor-fields">
      <h3>
        {module?.name}｜{addressRef(address)}
        <small>
          {objectTypeOf(address.area)?.name ??
            (register ? '16 位元暫存器' : '位元')}
          {address.note ? `｜${address.note}` : ''}
        </small>
      </h3>

      {covering.length > 0 && (
        <p className="hint">
          此暫存器是{' '}
          {covering
            .map((item) => `「${item.pointName}」（${rangeLabel(item, data)}）`)
            .join('、')}{' '}
          的後續字組。
        </p>
      )}

      {sourceUsers(address.id, data).length > 0 && (
        <p className="hint">
          此暫存器作為{' '}
          {sourceUsers(address.id, data)
            .map(({ point, role }) => `「${point.pointName}」的${role}`)
            .join('、')}
          。
        </p>
      )}

      {own.length > 0 && (
        <div className="point-tabs" role="tablist" aria-label="此位址的點位">
          {own.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === selectedPoint}
              onClick={() => onSelectPoint(item.id)}
            >
              {item.pointName || '（未命名）'}
              {bitLabel(item.decode) ? ` ${bitLabel(item.decode)}` : ''}
            </button>
          ))}
        </div>
      )}

      {canAdd && (
        <div className="add-point">
          {!register ? (
            <button
              type="button"
              className="primary"
              disabled={data.equipment.length === 0}
              onClick={() => addPoint('bit')}
            >
              ＋ 分配為點位
            </button>
          ) : (
            <>
              <span>＋ 綁定點位：</span>
              {decodeKinds.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  onClick={() => addPoint(item.kind)}
                >
                  {item.label}
                </button>
              ))}
            </>
          )}
        </div>
      )}

      {point && (
        <PointEditor
          key={point.id}
          point={point}
          address={address}
          data={data}
          onChange={onChange}
          onRemoved={() => onSelectPoint(undefined)}
          links={links}
        />
      )}
    </div>
  );
}
