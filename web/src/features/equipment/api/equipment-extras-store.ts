import type {
  ColorTempConfig,
  Equipment,
  EquipmentData,
  Point,
} from '../model/equipment';
import { withSlots } from '../model/lighting-slots';

/**
 * 伺服器還沒有對應欄位的設備與點位設定，暫存在瀏覽器：
 * 電表設定與量測項目，隨能源管理改接後端時一併移除。
 * 早期暫存的警報跳轉目標與攝影機調整已改存伺服器：舊值不再套用，也不主動刪除。
 */
const key = 'scada-preview-equipment-extras-v1';

type EquipmentExtras = Pick<Equipment, 'meter'> & {
  /** 早期只存在瀏覽器的色溫；載入時併入照明設定，下次儲存後由伺服器保存 */
  readonly colorTemp?: ColorTempConfig;
};
type PointExtras = Pick<Point, 'meterItem'>;

/** 改存伺服器前寫在瀏覽器的欄位。 */
const legacyKeys = ['alarmTarget', 'alarmCameras'];

export type Extras = {
  readonly equipment: Readonly<Record<string, EquipmentExtras>>;
  readonly points: Readonly<Record<string, PointExtras>>;
};

type Data = Pick<EquipmentData, 'equipment' | 'points'>;

/** 早期色溫設定直接寫入色溫（K）：換成「寫入值對應色溫」的格式，數值照舊。 */
function upgradeColorTemp(extra: Record<string, unknown>) {
  const config = extra.colorTemp as Record<string, unknown> | undefined;
  if (!config) return extra;
  if (config.mode === 'stepless' && config.kelvinMin === undefined)
    return {
      ...extra,
      colorTemp: { ...config, kelvinMin: config.min, kelvinMax: config.max },
    };
  if (config.mode === 'steps' && Array.isArray(config.steps))
    return {
      ...extra,
      colorTemp: {
        ...config,
        steps: config.steps.map((step: Record<string, unknown>) => ({
          ...step,
          kelvin: step.kelvin ?? step.value,
        })),
      },
    };
  return extra;
}

/** 出現的頁面已改存伺服器，瀏覽器暫存的舊內容不再使用。 */
function withoutPlacements(extra: object) {
  const rest: Record<string, unknown> = { ...extra };
  delete rest.placements;
  return rest;
}

export function loadExtras(): Extras {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof value !== 'object' || value === null)
      return { equipment: {}, points: {} };
    const { equipment, points } = value as Record<string, unknown>;
    // 照明功能綁定已改存伺服器，瀏覽器暫存的舊內容不再使用
    const cleaned = Object.fromEntries(
      Object.entries((equipment ?? {}) as Record<string, object>).map(
        ([id, extra]) => {
          const { lighting: _old, ...rest } = withoutPlacements(extra);
          void _old;
          return [id, upgradeColorTemp(rest)];
        },
      ),
    );
    return {
      equipment: cleaned as Extras['equipment'],
      points: Object.fromEntries(
        Object.entries((points ?? {}) as Record<string, object>).map(
          ([id, extra]) => [id, withoutPlacements(extra)],
        ),
      ) as Extras['points'],
    };
  } catch {
    return { equipment: {}, points: {} };
  }
}

const legacyOf = (extra: object | undefined) =>
  Object.fromEntries(
    Object.entries(extra ?? {}).filter(([name]) => legacyKeys.includes(name)),
  );

function keepingLegacy<T extends object>(
  next: Readonly<Record<string, T>>,
  stored: Readonly<Record<string, T>>,
) {
  const result: Record<string, object> = { ...next };
  for (const [id, extra] of Object.entries(stored)) {
    const legacy = legacyOf(extra);
    if (Object.keys(legacy).length) result[id] = { ...legacy, ...next[id] };
  }
  return result;
}

export function saveExtras({ equipment, points }: Extras) {
  const stored = loadExtras();
  localStorage.setItem(
    key,
    JSON.stringify({
      equipment: keepingLegacy(equipment, stored.equipment),
      points: keepingLegacy(points, stored.points),
    }),
  );
}

const present = <T extends object>(value: T) =>
  Object.values(value).some((item) => item !== undefined);

/** 拆成伺服器保存的核心欄位與瀏覽器暫存的額外欄位。 */
export function splitExtras(data: Data): { core: Data; extras: Extras } {
  const equipmentExtras: Record<string, EquipmentExtras> = {};
  const pointExtras: Record<string, PointExtras> = {};
  const equipment = data.equipment.map((item) => {
    const { meter, ...core } = item;
    const extra = { meter };
    if (present(extra)) equipmentExtras[item.id] = extra;
    return core;
  });
  const points = data.points.map((item) => {
    const { meterItem, ...core } = item;
    const extra = { meterItem };
    if (present(extra)) pointExtras[item.id] = extra;
    return core;
  });
  return {
    core: { equipment, points },
    extras: { equipment: equipmentExtras, points: pointExtras },
  };
}

/** 把瀏覽器暫存的額外欄位併回伺服器的設備與點位。 */
export function mergeExtras(data: Data, extras: Extras = loadExtras()): Data {
  const strip = <T extends object>(value: T | undefined) =>
    value
      ? Object.fromEntries(
          Object.entries(value).filter(
            ([name, item]) => item !== undefined && !legacyKeys.includes(name),
          ),
        )
      : {};
  const pointIds = new Set(data.points.map(({ id }) => id));
  return {
    equipment: data.equipment.map((item) => {
      const { colorTemp, ...extra } = extras.equipment[item.id] ?? {};
      return {
        ...item,
        ...strip(extra),
        ...(colorTemp &&
          !item.lighting?.colorTemp &&
          pointIds.has(colorTemp.pointId) && {
            lighting: {
              ...withSlots(item, data.points).lighting,
              colorTemp,
            },
          }),
      };
    }),
    points: data.points.map((item) => ({
      ...item,
      ...strip(extras.points[item.id]),
    })),
  };
}
