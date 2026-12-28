import { api, send } from '@/shared/api';
import type { ModbusConnection } from '@/features/communication';
import { toPointBody, type EquipmentData } from '@/features/equipment';
import { applyDeviceImport } from '../model/device-import-apply';
import { moduleNameOf, type ImportPlan } from '../model/device-import-plan';
import { comboIds, sourceIds, type Place } from '../model/template-settings';

type Client = typeof api;

/** 將建立（或已建立）的數量。 */
export type DeviceImportSummary = {
  readonly connections: number;
  readonly modules: number;
  readonly equipment: number;
  readonly points: number;
};

/** 建立完成的數量，與設備所在的通訊模組。 */
export type DeviceImportResult = DeviceImportSummary & {
  readonly moduleId: string;
};

type Preview = {
  readonly id: string;
  readonly problems: readonly { readonly message: string }[];
};

/** 連線與模組：既有的只填 id。 */
function modbusTarget({ row, connection, module }: ImportPlan) {
  return {
    connection:
      connection?.kind === 'existing'
        ? { id: connection.id }
        : { host: row.host, port: row.port },
    module:
      module.kind === 'existing'
        ? { id: module.id }
        : {
            unitId: row.unitId,
            name: moduleNameOf(row),
            templateName: row.template.name,
          },
    registerBlock: row.template.registerBlock,
    coilBlock: row.template.coilBlock,
  };
}

/** BACnet 設備：既有的只填 id，新設備的名稱沿用展開時取的名稱。 */
function bacnetTarget(
  { row, module }: ImportPlan,
  data: EquipmentData,
  expanded: EquipmentData,
) {
  if (module.kind === 'existing') return { id: module.id };
  const known = new Set(data.modules.map(({ id }) => id));
  return {
    host: row.host,
    port: row.port,
    name: expanded.modules.find(({ id }) => !known.has(id))!.name,
  };
}

/** 把預覽依設定檔展開成匯入 API 的內容。 */
function importBody(
  plan: ImportPlan,
  connections: readonly ModbusConnection[],
  data: EquipmentData,
) {
  const { row } = plan;
  // 沿用前端展開迴路的結果，取出本次新增的設備、點位與其位址
  const result = applyDeviceImport([plan], connections, data, () =>
    crypto.randomUUID(),
  );
  const known = new Set(data.equipment.map(({ id }) => id));
  const addresses = new Map(
    result.data.addresses.map((address) => [address.id, address]),
  );
  return {
    ...(row.template.protocol === 'bacnet'
      ? { bacnet: bacnetTarget(plan, data, result.data) }
      : modbusTarget(plan)),
    equipment: result.data.equipment
      .filter(({ id }) => !known.has(id))
      .map((item) => ({
        name: item.name,
        subsystemId: item.subsystemId,
        pageId: item.pageId || null,
        icon: item.icon ?? null,
        meter: item.meter ? { kind: item.meter.kind } : null,
        runPointId: item.runPointId ?? null,
        points: result.data.points
          .filter((point) => point.equipmentId === item.id)
          .map((point) => {
            const address = addresses.get(point.addressId)!;
            return {
              area: address.area,
              offset: address.offset,
              meterItem: point.meterItem ?? null,
              settings: toPointBody(point),
              // 組合位元、小數位與倍率來源的位址
              related: [
                ...comboIds(point.decode),
                ...sourceIds(point.decode),
              ].map((id) => {
                const { area, offset } = addresses.get(id)!;
                return { id, area, offset };
              }),
            };
          }),
      })),
  };
}

/**
 * 匯入設備：先建立預覽讓伺服器檢查全部問題，沒有問題才套用（整批成功或整批不變）。
 * 有問題時丟出錯誤，訊息列出全部原因。
 */
export async function importDevices(
  plan: ImportPlan,
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  client: Client = api,
): Promise<DeviceImportResult> {
  return submitImport(importBody(plan, connections, data), client);
}

export function importModuleAddresses(
  body: {
    connection: { id: string };
    module: { unitId: number; name: string; templateName: string };
    registerBlock?: number;
    coilBlock?: number;
    addresses: readonly Place[];
  },
  client: Client = api,
) {
  return submitImport(body, client);
}

async function submitImport(
  body: unknown,
  client: Client,
): Promise<DeviceImportResult> {
  const preview = (await send(
    client.POST('/api/acquisition/device-imports', {
      body: body as never,
    }),
  )) as unknown as Preview;
  if (preview.problems.length > 0)
    throw new Error(preview.problems.map(({ message }) => message).join('；'));
  const applied = (await send(
    client.PATCH('/api/acquisition/device-imports/{id}', {
      params: { path: { id: preview.id } },
      body: { status: 'applied' },
    }),
  )) as unknown as {
    readonly summary: DeviceImportSummary;
    readonly moduleId: string;
  };
  return { ...applied.summary, moduleId: applied.moduleId };
}
