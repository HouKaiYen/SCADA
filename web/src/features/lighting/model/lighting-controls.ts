import {
  type Point,
  type LiveReadings,
  simValue,
  type EquipmentData,
  pointOnline,
  canSwitch,
  type ColorTempConfig,
  type ControlPermission,
} from '@/features/equipment';
import type { LightingSwitch, Light } from './lighting';
import { nameOrUnnamed } from '@/shared/lib';

/** 可顯示亮或滅的點位：數位位元或代碼對照，不含數值。 */
const isStatusPoint = ({ decode }: Point) =>
  decode.kind === 'bit' ||
  decode.kind === 'registerBit' ||
  decode.kind === 'codeMap';

function isOn(source: Point, live: LiveReadings) {
  const value = simValue(source, {}, live);
  return source.decode.kind === 'codeMap'
    ? String(value) !== source.decode.codes[0]?.code
    : Number(value) === 1;
}

/**
 * 「設備與點位」中本樓層照明設備的開關列。
 * - 每個可控制的點位一列；亮或滅依序取該點位的「實際值」、設備的「狀態點位」，都沒有時取控制點位自己的讀值。
 * - 設備只有狀態點位、沒有控制點位時，仍列出一列（不能操作），燈具範圍可掛在它底下。
 */
export function lightingSwitches(
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
): LightingSwitch[] {
  return data.equipment
    .filter((item) => item.subsystemId === 'lighting' && item.pageId === pageId)
    .flatMap((equipment) => {
      const own = data.points.filter(
        (point) => point.equipmentId === equipment.id,
      );
      const set = own.find(({ id }) => id === equipment.runPointId);
      // 唯讀的開關狀態點位（綁定為「狀態顯示」）；只有一個開關時，沒有指定實際值也以它為狀態
      const readOnly = own.find(
        (point) => !point.writable && isStatusPoint(point),
      );
      const row = (
        point: Point,
        status: Point,
        controllable: boolean,
        statusOnly = false,
      ) => ({
        id: point.id,
        name: nameOrUnnamed(point.pointName),
        equipmentId: equipment.id,
        equipment: equipment.name,
        on: isOn(status, live),
        online: online(status, data),
        controllable,
        statusOnly,
        separateStatus: status.id !== point.id,
      });
      // 已設定照明功能：開關控制取綁定的點位，狀態顯示取設備的狀態點位，不再推算
      if (equipment.lighting) {
        const control = own.find(
          ({ id }) => id === equipment.lighting?.switchPointId,
        );
        if (control)
          return [row(control, set ?? control, online(control, data))];
        return set ? [row(set, set, false, true)] : [];
      }
      const controls = own.filter(canSwitch);
      if (controls.length === 0) {
        const status = set ?? readOnly;
        return status ? [row(status, status, false, true)] : [];
      }
      return controls.map((point) => {
        const status =
          own.find(({ id }) => id === point.feedbackPointId) ??
          set ??
          (controls.length === 1 ? readOnly : undefined) ??
          point;
        return row(point, status, online(point, data));
      });
    });
}

export type LightingDimmer = {
  /** 沒有控制權限：只顯示目前的值 */
  /** 目前帳號沒有控制權限 */
  readonly locked?: boolean;
  readonly id: string;
  readonly name: string;
  readonly equipmentId: string;
  readonly equipment: string;
  /** 無段為滑桿，按鍵為幾個檔位按鈕 */
  readonly kind: 'stepless' | 'steps';
  /** 目前亮度（無段）或目前檔位的代碼（按鍵） */
  readonly value: number;
  readonly unit: string;
  /** 無段調光的範圍 */
  readonly min: number;
  readonly max: number;
  readonly steps: readonly {
    readonly code: number;
    readonly text: string;
    /** 色溫的檔位對應的色溫（K） */
    readonly kelvin?: number;
  }[];
  /** 色溫的無段範圍：最小寫入值對應 min（K），最大寫入值對應 max（K） */
  readonly kelvin?: { readonly min: number; readonly max: number };
  readonly online: boolean;
};

/** 調光的寫入值換成亮度百分比：最小寫入值是 0%、最大寫入值是 100%，寫入值範圍不一定是 0–100。 */
export function rawToPercent(item: LightingDimmer, raw: number) {
  const { min, max } = item;
  if (max === min) return 0;
  return Math.round(Math.min(1, Math.max(0, (raw - min) / (max - min))) * 100);
}

/** 色溫的寫入值換成色溫（K），線性對應；不是色溫功能時回傳原值。 */
export function rawToKelvin(item: LightingDimmer, raw: number) {
  const { kelvin, min, max } = item;
  if (!kelvin || max === min) return raw;
  const ratio = Math.min(1, Math.max(0, (raw - min) / (max - min)));
  return Math.round(kelvin.min + ratio * (kelvin.max - kelvin.min));
}

/** 點位是否在線上；預覽用模擬值決定。 */
type Online = (point: Point, data: EquipmentData) => boolean;

type FunctionConfig =
  | NonNullable<
      NonNullable<EquipmentData['equipment'][number]['lighting']>['dimmer']
    >
  | ColorTempConfig;

/** 本樓層照明設備綁定的數值功能（調光或色溫）：無段為滑桿，按鍵為幾個檔位。 */
function lightingFunctions(
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online,
  pick: (
    equipment: EquipmentData['equipment'][number],
  ) => FunctionConfig | undefined,
  fallback: { min: number; max: number },
): LightingDimmer[] {
  return data.equipment
    .filter((item) => item.subsystemId === 'lighting' && item.pageId === pageId)
    .flatMap((equipment) => {
      const config = pick(equipment);
      const point = data.points.find(
        ({ id, equipmentId }) =>
          id === config?.pointId && equipmentId === equipment.id,
      );
      if (!config || !point) return [];
      return [
        {
          id: point.id,
          name: nameOrUnnamed(point.pointName),
          equipmentId: equipment.id,
          equipment: equipment.name,
          kind: config.mode,
          value: Number(simValue(point, {}, live)) || 0,
          unit: point.unit,
          min: config.mode === 'stepless' ? config.min : fallback.min,
          max: config.mode === 'stepless' ? config.max : fallback.max,
          ...('kelvinMin' in config && {
            kelvin: { min: config.kelvinMin, max: config.kelvinMax },
          }),
          steps:
            config.mode === 'steps'
              ? config.steps.map((step) => ({
                  code: step.value,
                  text: step.text,
                  ...('kelvin' in step && { kelvin: step.kelvin }),
                }))
              : [],
          online: online(point, data),
        },
      ];
    });
}

/** 本樓層照明設備綁定的調光。 */
export const lightingDimmers = (
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
) =>
  lightingFunctions(
    data,
    pageId,
    live,
    online,
    (equipment) => equipment.lighting?.dimmer,
    { min: 0, max: 100 },
  );

/** 本樓層照明設備綁定的色溫；沒綁位址的設備沒有。 */
export const lightingColorTemps = (
  data: EquipmentData,
  pageId: string,
  live: LiveReadings,
  online: Online = pointOnline,
) =>
  lightingFunctions(
    data,
    pageId,
    live,
    online,
    (equipment) => equipment.lighting?.colorTemp,
    { min: 0, max: 100 },
  );

export type LightingEquipmentGroup = {
  readonly equipmentId: string;
  readonly equipment: string;
  readonly switches: readonly LightingSwitch[];
  readonly dimmers: readonly LightingDimmer[];
  readonly colorTemps: readonly LightingDimmer[];
};

/** 同一設備的開關、調光與色溫放在同一組（同一張卡片），依設備第一次出現的順序。 */
export function groupByEquipment(
  switches: readonly LightingSwitch[],
  dimmers: readonly LightingDimmer[],
  colorTemps: readonly LightingDimmer[] = [],
): LightingEquipmentGroup[] {
  const groups = new Map<string, LightingEquipmentGroup>();
  const of = (item: { equipmentId: string; equipment: string }) =>
    groups.get(item.equipmentId) ?? {
      equipmentId: item.equipmentId,
      equipment: item.equipment,
      switches: [],
      dimmers: [],
      colorTemps: [],
    };
  for (const item of switches) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      switches: [...group.switches, item],
    });
  }
  for (const item of dimmers) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      dimmers: [...group.dimmers, item],
    });
  }
  for (const item of colorTemps) {
    const group = of(item);
    groups.set(item.equipmentId, {
      ...group,
      colorTemps: [...group.colorTemps, item],
    });
  }
  return [...groups.values()];
}

/** 燈具屬於哪台設備；掛在已移除的開關下（找不到開關）時為 undefined。 */
export function equipmentOfLight(
  light: Light,
  switches: readonly LightingSwitch[],
) {
  return switches.find(({ id }) => id === light.switchId);
}

/** 某台設備所有開關的識別碼，滑到設備時用來標示它控制的燈具範圍。 */
export function switchIdsOf(
  equipmentId: string | undefined,
  switches: readonly LightingSwitch[],
) {
  return equipmentId === undefined
    ? []
    : switches
        .filter((item) => item.equipmentId === equipmentId)
        .map(({ id }) => id);
}

/** 依開關分組；開關已從「設備與點位」移除的燈具另列。 */
export function groupLights(
  switches: readonly LightingSwitch[],
  lights: readonly Light[],
) {
  const under = (id: string) => lights.filter((item) => item.switchId === id);
  return {
    groups: switches.map((control) => ({
      control,
      lights: under(control.id),
    })),
    orphans: lights.filter(
      ({ switchId }) => !switches.some(({ id }) => id === switchId),
    ),
  };
}

const permits =
  (data: EquipmentData, permission: ControlPermission) =>
  ({ id, equipmentId }: { id: string; equipmentId: string }) => {
    const equipment = data.equipment.find((item) => item.id === equipmentId);
    const point = data.points.find((item) => item.id === id);
    return !!equipment && !!point && permission.point(equipment, point);
  };

/** 沒有控制權限的開關反灰，不能操作。 */
export function permittedSwitches(
  switches: readonly LightingSwitch[],
  data: EquipmentData,
  permission: ControlPermission,
): LightingSwitch[] {
  const permitted = permits(data, permission);
  return switches.map((item) =>
    permitted(item) ? item : { ...item, locked: true },
  );
}

/** 沒有控制權限的調光與色溫反灰，不能操作。 */
export function permittedDimmers(
  dimmers: readonly LightingDimmer[],
  data: EquipmentData,
  permission: ControlPermission,
): LightingDimmer[] {
  const permitted = permits(data, permission);
  return dimmers.map((item) =>
    permitted(item) ? item : { ...item, locked: true },
  );
}
