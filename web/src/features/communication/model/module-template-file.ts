import {
  areaNames,
  isBacnet,
  mergeAddresses,
  sortAddresses,
  type Address,
  type AddressSource,
  type Area,
} from './address';
import { isBacnetArea, maxInstance } from './bacnet-objects';
import { networkRoundPauseMs, roundPauseError } from './communication';
import type { CommunicationData } from './communication-data';
import { moduleBlocks } from './module-form';

const format = 'scada-communication-module-template';
const version = 1;
const [register, coil] = moduleBlocks;

type TemplateAddress = Pick<Address, 'area' | 'offset' | 'note'>;
type ModuleTemplate = {
  name: string;
  addresses: readonly TemplateAddress[];
} & (
  | { protocol: 'modbus'; registerBlock: number; coilBlock: number }
  | { protocol: 'bacnet'; roundPauseMs: number }
);

export function downloadModuleTemplate(
  module: AddressSource,
  addresses: readonly Address[],
) {
  const settings = isBacnet(module)
    ? {
        protocol: 'bacnet',
        roundPauseMs: module.roundPauseMs ?? networkRoundPauseMs,
      }
    : {
        protocol: 'modbus',
        registerBlock: module.registerBlock ?? register.usual,
        coilBlock: module.coilBlock ?? coil.usual,
      };
  const content = JSON.stringify(
    {
      format,
      version,
      ...settings,
      name: module.name,
      addresses: sortAddresses(
        addresses.filter((item) => item.moduleId === module.id),
      ).map(({ area, offset, note }) => ({ area, offset, note })),
    },
    null,
    2,
  );
  const url = URL.createObjectURL(
    new Blob([content], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = `${module.name.trim().replace(/[\\/:*?"<>|]+/g, '_') || '通訊模組'}.module.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max;

export function parseModuleTemplate(
  text: string,
  target: AddressSource,
): ModuleTemplate {
  let file: Record<string, unknown>;
  try {
    file = record(JSON.parse(text));
  } catch {
    throw new Error('不是有效的 JSON 檔');
  }
  if (file.format !== format) throw new Error('不是通訊模組設定檔');
  if (file.version !== version) throw new Error('不支援此設定檔版本');
  const protocol = isBacnet(target) ? 'bacnet' : 'modbus';
  if (file.protocol !== protocol) throw new Error('設定檔與目標的通訊協定不同');
  const { name, registerBlock, coilBlock, roundPauseMs } = file;
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    !Array.isArray(file.addresses)
  )
    throw new Error('缺少名稱或通訊位址清單');

  const seen = new Set<string>();
  const addresses = file.addresses.map(
    (raw: unknown, index: number): TemplateAddress => {
      const { area, offset, note } = record(raw);
      if (
        typeof area !== 'string' ||
        !(protocol === 'bacnet'
          ? isBacnetArea(area)
          : Object.hasOwn(areaNames, area)) ||
        !integer(offset, 0, protocol === 'bacnet' ? maxInstance : 65535) ||
        typeof note !== 'string' ||
        note.length > 200
      )
        throw new Error(`第 ${index + 1} 筆通訊位址格式不正確`);
      const key = `${area}:${offset}`;
      if (seen.has(key)) throw new Error(`第 ${index + 1} 筆通訊位址重複`);
      seen.add(key);
      return { area: area as Area, offset, note };
    },
  );

  if (protocol === 'bacnet') {
    if (
      typeof roundPauseMs !== 'number' ||
      roundPauseError(String(roundPauseMs))
    )
      throw new Error('每輪間隔不正確');
    return { protocol, name, addresses, roundPauseMs };
  }
  if (
    !integer(registerBlock, 1, register.max) ||
    !integer(coilBlock, 1, coil.max)
  )
    throw new Error('讀取區塊大小不正確');
  return { protocol, name, addresses, registerBlock, coilBlock };
}

export function applyModuleTemplate(
  template: ModuleTemplate,
  module: AddressSource,
  data: CommunicationData,
  createId: () => string,
) {
  const settings =
    template.protocol === 'bacnet'
      ? { roundPauseMs: template.roundPauseMs }
      : {
          registerBlock: template.registerBlock,
          coilBlock: template.coilBlock,
        };
  const merged = mergeAddresses(
    data.addresses,
    template.addresses.map((item) => ({ ...item, moduleId: module.id })),
    createId,
  );
  return {
    added: merged.added,
    skipped: merged.skipped,
    next: {
      modules: data.modules.map((item) =>
        item.id === module.id ? { ...item, ...settings } : item,
      ),
      addresses: merged.addresses,
    },
  };
}
