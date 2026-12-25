import type { ColorTempConfig, EquipmentData } from '../model/equipment';
import { withSlots } from '../model/lighting-slots';

/**
 * 早期只存在瀏覽器的色溫設定：載入時併入照明設定，下次儲存後由伺服器保存並從瀏覽器移除。
 * 同一份暫存裡的其他舊設定（電表、跳轉目標等）已改存伺服器，不再讀取，也不主動刪除。
 */
const key = 'scada-preview-equipment-extras-v1';

type Data = Pick<EquipmentData, 'equipment' | 'points'>;
type Stored = { readonly equipment?: Record<string, Record<string, unknown>> };

function read(): Stored {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value === 'object' && value !== null ? value : {};
  } catch {
    return {};
  }
}

/** 最早的格式直接寫入色溫（K）：換成「寫入值對應色溫」的格式，數值照舊。 */
function upgraded(config: Record<string, unknown>) {
  if (config.mode === 'stepless' && config.kelvinMin === undefined)
    return { ...config, kelvinMin: config.min, kelvinMax: config.max };
  if (config.mode === 'steps' && Array.isArray(config.steps))
    return {
      ...config,
      steps: config.steps.map((step: Record<string, unknown>) => ({
        ...step,
        kelvin: step.kelvin ?? step.value,
      })),
    };
  return config;
}

/** 伺服器沒有色溫、且色溫點位仍存在時，沿用瀏覽器裡的舊設定。 */
export function withLegacyColorTemp(data: Data): Data {
  const { equipment = {} } = read();
  const pointIds = new Set(data.points.map(({ id }) => id));
  return {
    equipment: data.equipment.map((item) => {
      const old = equipment[item.id]?.colorTemp;
      if (!old || item.lighting?.colorTemp) return item;
      const colorTemp = upgraded(
        old as Record<string, unknown>,
      ) as unknown as ColorTempConfig;
      if (!pointIds.has(colorTemp.pointId)) return item;
      return {
        ...item,
        lighting: { ...withSlots(item, data.points).lighting, colorTemp },
      };
    }),
    points: data.points,
  };
}

/** 色溫已隨照明設定送到伺服器，從瀏覽器移除。 */
export function clearLegacyColorTemp() {
  const stored = read();
  const entries = Object.entries(stored.equipment ?? {});
  if (!entries.some(([, extra]) => extra.colorTemp)) return;
  localStorage.setItem(
    key,
    JSON.stringify({
      ...stored,
      equipment: Object.fromEntries(
        entries.map(([id, extra]) => {
          const rest = { ...extra };
          delete rest.colorTemp;
          return [id, rest];
        }),
      ),
    }),
  );
}
