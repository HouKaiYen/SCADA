import { addressRef, type Address } from '@/features/communication';
import { type Equipment, type EquipmentData } from '../model/equipment';
import {
  freeMeterAddresses,
  meterPoint,
  meterSettings,
  type MeterItem,
} from '../model/meter';
import './meter.css';

const optionText = (item: Address) =>
  [addressRef(item), item.note].filter(Boolean).join('　');

/** 點位表中項目的起始位址；只列模組中尚未使用的數值位址。 */
export function MeterAddressSelect({
  equipment,
  item,
  data,
  onChoose,
}: {
  equipment: Equipment;
  item: MeterItem;
  data: EquipmentData;
  onChoose: (address: Address) => void;
}) {
  const point = meterPoint(equipment.id, item.key, data.points);
  const current = data.addresses.find(({ id }) => id === point?.addressId);
  const free = freeMeterAddresses(
    meterSettings(equipment, data).moduleId,
    data,
  );
  const options = current ? [current, ...free] : free;
  return (
    <select
      className="meter-address"
      aria-label={`${item.label}的通訊位址`}
      aria-invalid={!current}
      value={current?.id ?? ''}
      disabled={options.length === 0}
      onChange={(event) => {
        const address = options.find(({ id }) => id === event.target.value);
        if (address) onChoose(address);
      }}
    >
      {!current && (
        <option value="">
          {options.length ? '請選擇位址' : '此模組沒有可用的數值位址'}
        </option>
      )}
      {options.map((address) => (
        <option key={address.id} value={address.id}>
          {optionText(address)}
        </option>
      ))}
    </select>
  );
}

/** 是否在能源管理卡片顯示此項目；勾選後需選擇位址。 */
export function MeterItemCheck({
  item,
  shown,
  onChange,
}: {
  item: MeterItem;
  shown: boolean;
  onChange: (shown: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      className="meter-check"
      aria-label={`顯示${item.label}`}
      checked={shown}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}
