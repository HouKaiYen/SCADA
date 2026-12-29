import type { Address } from '@/features/communication';
import {
  bindSlot,
  decodeFor,
  newPoint,
  placeBits,
  removeConfirmText,
  removePoint,
  replaceAddress,
  slotBindProblem,
  slotPoint,
  toggleMeterItem,
  unbindSlot,
  withSlots,
  type Decoding,
  type Equipment,
  type EquipmentData,
  type LightingSlot,
  type MeterItem,
  type Point,
} from '@/features/equipment';
import { confirmAction } from '@/shared/ui';
import { withUsage } from './with-usage';
import type { EquipmentSelection } from './use-equipment-selection';

/** 設備底下點位的綁定、更換位址與移除。 */
export function usePointBinding({
  data,
  equipment,
  onChange,
  selection,
}: {
  data: EquipmentData;
  equipment: Equipment | undefined;
  onChange: (next: EquipmentData) => void;
  selection: EquipmentSelection;
}) {
  const {
    selected,
    selectedPoint,
    setSelectedPoint,
    picking,
    setPicking,
    setSlotMessage,
  } = selection;
  const points = data.points.filter((item) => item.equipmentId === selected);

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

  async function toggleItem(item: MeterItem, shown: boolean) {
    if (!equipment) return;
    const bound = points.find((entry) => entry.meterItem === item.key);
    if (
      !shown &&
      bound &&
      !(await confirmAction({
        action: '移除',
        message: withUsage(removeConfirmText(data, bound), bound.id),
        danger: true,
      }))
    )
      return;
    onChange(toggleMeterItem(data, equipment, item.key, shown));
    if (!shown && bound?.id === selectedPoint) setSelectedPoint(undefined);
  }

  async function clearSlot(slot: LightingSlot) {
    if (!equipment) return;
    const bound = slotPoint(withSlots(equipment, points), points, slot);
    if (
      bound &&
      !(await confirmAction({
        action: '移除',
        message: withUsage(removeConfirmText(data, bound), bound.id),
        danger: true,
      }))
    )
      return;
    onChange(unbindSlot(data, equipment, slot));
    if (bound?.id === selectedPoint) setSelectedPoint(undefined);
  }

  async function remove(item: Point) {
    if (
      !(await confirmAction({
        action: '移除',
        message: withUsage(removeConfirmText(data, item), item.id),
        danger: true,
      }))
    )
      return;
    onChange(removePoint(data, item.id));
    if (selectedPoint === item.id) setSelectedPoint(undefined);
  }

  return { pick, toggleItem, clearSlot, remove };
}
