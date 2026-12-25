import {
  objectTypeOf,
  addressRef,
  isRegister,
  type Address,
} from '@/features/communication';
import {
  bitLabel,
  newPoint,
  placeBits,
  pointsOnAddress,
  rangeLabel,
  sourceUsers,
  type Decoding,
  type EquipmentData,
} from '../model/equipment';
import { PointEditor } from './point-editor/PointEditor';
import { decodeFor, decodeKinds } from '../model/point-shared';
import type { PointLinks } from '../model/point-links';

/** 單一通訊位址上的點位：查看使用情形、分配與編輯。 */
export function AddressEditor({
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
