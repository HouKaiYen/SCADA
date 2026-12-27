import { canWrite, isRegister, type Address } from '@/features/communication';
import { canSwitch } from './code-control';
import { defaultNumber, newPoint, replaceAddress } from './point-draft';
import { placeBits } from './point-decoding';
import { removePoint } from './point-usage';
import {
  type Decoding,
  type Equipment,
  type EquipmentData,
  type LightingConfig,
  type Point,
} from './equipment';

/** 照明設備固定的三個功能格；沒綁位址的格子就是沒有該功能。 */
export type LightingSlot = 'switch' | 'status' | 'dimmer' | 'colorTemp';

export const lightingSlotLabel: Readonly<Record<LightingSlot, string>> = {
  switch: '開關控制',
  status: '狀態顯示',
  dimmer: '調光',
  colorTemp: '色溫',
};

const pointName: Readonly<Record<LightingSlot, string>> = {
  switch: '開關控制',
  status: '開關狀態',
  dimmer: '調光',
  colorTemp: '色溫',
};

/**
 * 已設定功能格的設備原樣回傳；舊設備（沒有設定）把唯一可開關的點位當作開關控制，
 * 之後改動任何功能格時才不會讓它消失。
 */
export function withSlots(
  equipment: Equipment,
  points: readonly Point[],
): Equipment {
  if (equipment.lighting) return equipment;
  const controls = points.filter(
    (point) => point.equipmentId === equipment.id && canSwitch(point),
  );
  return {
    ...equipment,
    lighting: controls.length === 1 ? { switchPointId: controls[0].id } : {},
  };
}

/** 該功能格目前綁定的點位。 */
export function slotPoint(
  equipment: Equipment,
  points: readonly Point[],
  slot: LightingSlot,
): Point | undefined {
  const id =
    slot === 'switch'
      ? equipment.lighting?.switchPointId
      : slot === 'status'
        ? equipment.runPointId
        : slot === 'colorTemp'
          ? equipment.lighting?.colorTemp?.pointId
          : equipment.lighting?.dimmer?.pointId;
  return id ? points.find((point) => point.id === id) : undefined;
}

/** 位址不能綁到該功能時的原因；可以時為 undefined。 */
export function slotBindProblem(
  slot: LightingSlot,
  address: Address,
): string | undefined {
  if (slot === 'switch' && !canWrite(address.area))
    return '此位址只能讀取，不能當開關控制，請選 Coil 或 Holding Register。';
  if (
    (slot === 'dimmer' || slot === 'colorTemp') &&
    !(canWrite(address.area) && isRegister(address.area))
  )
    return `${lightingSlotLabel[slot]}需要可寫入的暫存器（Holding Register）。`;
  return undefined;
}

const bitDecode = (address: Address): Decoding =>
  isRegister(address.area) ? { kind: 'registerBit', bit: 0 } : { kind: 'bit' };

/** 色溫預設：寫入值 0–100 對應 2700–6500K。 */
export const colorTempDefault = {
  mode: 'stepless' as const,
  pointId: '',
  min: 0,
  max: 100,
  kelvinMin: 2700,
  kelvinMax: 6500,
};

function withSlot(
  equipment: Equipment,
  slot: LightingSlot,
  pointId: string | undefined,
): Equipment {
  if (slot === 'status') return { ...equipment, runPointId: pointId };
  const lighting: LightingConfig = equipment.lighting ?? {};
  if (slot === 'colorTemp')
    return {
      ...equipment,
      lighting: {
        ...lighting,
        colorTemp: {
          ...(lighting.colorTemp ?? colorTempDefault),
          pointId: pointId ?? '',
        },
      },
    };
  if (slot === 'switch')
    return { ...equipment, lighting: { ...lighting, switchPointId: pointId } };
  const dimmer = lighting.dimmer ?? {
    mode: 'stepless' as const,
    pointId: '',
    min: 0,
    max: 100,
  };
  return {
    ...equipment,
    lighting: { ...lighting, dimmer: { ...dimmer, pointId: pointId ?? '' } },
  };
}

/**
 * 把位址綁到功能格：格子已有點位時更換位址，否則建立點位。
 * 開關控制為可控制的數位點位，狀態顯示為唯讀的數位點位，調光為可控制的數值點位。
 * 位址不適合該功能時原樣回傳。
 */
export function bindSlot(
  data: EquipmentData,
  equipment: Equipment,
  slot: LightingSlot,
  address: Address,
  createId: () => string = () => crypto.randomUUID(),
): EquipmentData {
  if (slotBindProblem(slot, address)) return data;
  equipment = withSlots(equipment, data.points);
  data = {
    ...data,
    equipment: data.equipment.map((item) =>
      item.id === equipment.id ? equipment : item,
    ),
  };
  const existing = slotPoint(equipment, data.points, slot);
  const numeric = slot === 'dimmer' || slot === 'colorTemp';
  const raw = numeric ? defaultNumber : bitDecode(address);
  const decode = placeBits(raw, data.points, address.id);
  if (existing)
    return {
      ...data,
      points: data.points.map((point) =>
        point.id === existing.id
          ? replaceAddress(point, address, decode)
          : point,
      ),
    };
  const created: Point = {
    ...newPoint(address, equipment.id, decode),
    id: createId(),
    pointName: pointName[slot],
    writable: slot !== 'status',
    unit: slot === 'dimmer' ? '%' : slot === 'colorTemp' ? 'K' : '',
  };
  return {
    ...data,
    equipment: data.equipment.map((item) =>
      item.id === equipment.id ? withSlot(item, slot, created.id) : item,
    ),
    points: [...data.points, created],
  };
}

/** 清空功能格：移除它的點位與設備上的綁定。 */
export function unbindSlot(
  data: EquipmentData,
  equipment: Equipment,
  slot: LightingSlot,
): EquipmentData {
  const point = slotPoint(withSlots(equipment, data.points), data.points, slot);
  return point ? removePoint(data, point.id) : data;
}
