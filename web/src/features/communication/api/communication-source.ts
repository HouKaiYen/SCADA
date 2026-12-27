import { api, send } from '@/shared/api';
import {
  isBacnet,
  type Address,
  type CommunicationModule,
  type ModbusArea,
} from '../model/address';
import { isBacnetArea } from '../model/bacnet-objects';
import type {
  AttachedDevice,
  LinkStatus,
  ModbusConnection,
  Parity,
} from '../model/communication';
import type { CommunicationData } from '../model/communication-data';
import { asLinkStatus, list, record } from './communication-values';

type Client = typeof api;

/** 伺服器保存的 Modbus 通訊設定：連線、通訊模組與位址。BACnet 見 `bacnet-source`。 */
export type ModbusState = {
  readonly connections: readonly ModbusConnection[];
  readonly modules: readonly CommunicationModule[];
  readonly addresses: readonly Address[];
};

/** 通訊狀態換成品質計數，讓既有的彙總規則沿用。 */
const countsOf = (status: LinkStatus) =>
  status === 'online'
    ? { good: 1, lost: 0 }
    : status === 'offline'
      ? { good: 0, lost: 1 }
      : status === 'partial'
        ? { good: 1, lost: 1 }
        : { good: 0, lost: 0 };

function toConnection(
  item: Record<string, unknown>,
  devices: readonly AttachedDevice[],
): ModbusConnection {
  const base = {
    id: String(item.id),
    devices,
    timeoutMs: Number(item.timeoutMs),
    retries: Number(item.retries),
    roundPauseMs: Number(item.roundPauseMs),
    retryAfterSeconds: Number(item.retryAfterSeconds),
    requestPauseMs: Number(item.requestPauseMs),
  };
  return item.transport === 'tcp'
    ? {
        ...base,
        transport: 'tcp',
        host: String(item.host),
        port: Number(item.port),
      }
    : {
        ...base,
        transport: 'rtu',
        serialPort: String(item.serialPort),
        baudRate: Number(item.baudRate),
        dataBits: 8,
        parity: String(item.parity) as Parity,
        stopBits: Number(item.stopBits) === 2 ? 2 : 1,
      };
}

/** 讀取伺服器上的連線、模組與全部位址。 */
export async function loadModbusState(
  client: Client = api,
): Promise<ModbusState> {
  const rows = list(await send(client.GET('/api/acquisition/connections'))).map(
    record,
  );
  const connections: ModbusConnection[] = [];
  const modules: CommunicationModule[] = [];
  for (const row of rows) {
    const own = list(row.modules).map(record);
    const devices = own.map((item): AttachedDevice => ({
      id: String(item.id),
      name: String(item.name),
      unitId: Number(item.unitId),
      ...countsOf(asLinkStatus(item.status)),
    }));
    connections.push(toConnection(row, devices));
    for (const item of own) {
      const status = asLinkStatus(item.status);
      modules.push({
        id: String(item.id),
        connectionId: String(row.id),
        name: String(item.name),
        unitId: Number(item.unitId),
        ...(item.registerBlock != null && {
          registerBlock: Number(item.registerBlock),
        }),
        ...(item.coilBlock != null && { coilBlock: Number(item.coilBlock) }),
        online: status !== 'offline',
        status,
      });
    }
  }
  const addresses = (
    await Promise.all(
      modules.map(async ({ id }) =>
        list(
          await send(
            client.GET('/api/acquisition/modules/{id}/addresses', {
              params: { path: { id } },
            }),
          ),
        ).map((item): Address => {
          const address = record(item);
          return {
            id: String(address.id),
            moduleId: id,
            area: String(address.area) as ModbusArea,
            offset: Number(address.offset),
            note: String(address.note ?? ''),
          };
        }),
      ),
    )
  ).flat();
  return { connections, modules, addresses };
}

/** 通訊資料中的 Modbus 部分。 */
function modbusPart(data: CommunicationData) {
  const modules = data.modules.filter(
    (item): item is CommunicationModule => !isBacnet(item),
  );
  const ids = new Set(modules.map(({ id }) => id));
  return {
    modules,
    addresses: data.addresses.filter(
      ({ area, moduleId }) => !isBacnetArea(area) && ids.has(moduleId),
    ),
  };
}

function connectionBody(connection: ModbusConnection) {
  const base = {
    transport: connection.transport,
    timeoutMs: connection.timeoutMs,
    retries: connection.retries,
    roundPauseMs: connection.roundPauseMs,
    retryAfterSeconds: connection.retryAfterSeconds,
    requestPauseMs: connection.requestPauseMs,
  };
  return connection.transport === 'tcp'
    ? { ...base, host: connection.host, port: connection.port }
    : {
        ...base,
        serialPort: connection.serialPort,
        baudRate: connection.baudRate,
        dataBits: connection.dataBits,
        parity: connection.parity,
        stopBits: connection.stopBits,
      };
}

const maxBatch = 500;
const refOf = (area: ModbusArea, offset: number) => {
  const prefix = {
    coil: '0',
    discreteInput: '1',
    inputRegister: '3',
    holdingRegister: '4',
  }[area];
  const number = offset + 1;
  return `${prefix}${String(number).padStart(number > 9999 ? 5 : 4, '0')}`;
};

/**
 * 把畫面上修改前後的差異送到伺服器：先刪除（位址、模組、連線），再新增與修改（連線、模組、位址）。
 * 識別碼由前端產生，設備與點位引用位址時不必等伺服器回覆。
 */
export async function syncModbus(
  before: { connections: readonly ModbusConnection[]; data: CommunicationData },
  after: { connections: readonly ModbusConnection[]; data: CommunicationData },
  client: Client = api,
) {
  const old = modbusPart(before.data);
  const next = modbusPart(after.data);
  const ids = <T extends { id: string }>(items: readonly T[]) =>
    new Map(items.map((item) => [item.id, item]));
  const oldModules = ids(old.modules);
  const nextModules = ids(next.modules);
  const nextAddresses = ids(next.addresses);
  const oldConnections = ids(before.connections);
  const nextConnections = ids(after.connections);

  // 刪除：模組一併刪除其位址，所以已刪除模組的位址不必逐一刪除
  for (const address of old.addresses)
    if (!nextAddresses.has(address.id) && nextModules.has(address.moduleId))
      await send(
        client.DELETE('/api/acquisition/addresses/{id}', {
          params: { path: { id: address.id } },
        }),
      );
  for (const module of old.modules)
    if (!nextModules.has(module.id))
      await send(
        client.DELETE('/api/acquisition/modules/{id}', {
          params: { path: { id: module.id } },
        }),
      );
  for (const connection of before.connections)
    if (!nextConnections.has(connection.id))
      await send(
        client.DELETE('/api/acquisition/connections/{id}', {
          params: { path: { id: connection.id } },
        }),
      );

  for (const connection of after.connections) {
    const previous = oldConnections.get(connection.id);
    const body = connectionBody(connection);
    if (!previous)
      await send(
        client.POST('/api/acquisition/connections', {
          body: { id: connection.id, ...body } as never,
        }),
      );
    else if (JSON.stringify(connectionBody(previous)) !== JSON.stringify(body))
      await send(
        client.PUT('/api/acquisition/connections/{id}', {
          params: { path: { id: connection.id } },
          body: body as never,
        }),
      );
  }

  for (const module of next.modules) {
    const previous = oldModules.get(module.id);
    const body = {
      name: module.name,
      unitId: module.unitId,
      registerBlock: module.registerBlock,
      coilBlock: module.coilBlock,
    };
    if (!previous)
      await send(
        client.POST('/api/acquisition/connections/{id}/modules', {
          params: { path: { id: module.connectionId } },
          body: { id: module.id, ...body } as never,
        }),
      );
    else if (
      previous.name !== module.name ||
      previous.unitId !== module.unitId ||
      previous.registerBlock !== module.registerBlock ||
      previous.coilBlock !== module.coilBlock
    )
      await send(
        client.PUT('/api/acquisition/modules/{id}', {
          params: { path: { id: module.id } },
          body: body as never,
        }),
      );
  }

  const oldAddresses = ids(old.addresses);
  const created = next.addresses.filter(({ id }) => !oldAddresses.has(id));
  const byModule = new Map<string, Address[]>();
  for (const item of created)
    byModule.set(item.moduleId, [...(byModule.get(item.moduleId) ?? []), item]);
  for (const [moduleId, group] of byModule)
    for (let start = 0; start < group.length; start += maxBatch)
      await send(
        client.POST('/api/acquisition/modules/{id}/addresses', {
          params: { path: { id: moduleId } },
          body: {
            rows: group.slice(start, start + maxBatch).map((item) => ({
              id: item.id,
              address: refOf(item.area as ModbusArea, item.offset),
              note: item.note,
            })),
          } as never,
        }),
      );
  for (const address of next.addresses) {
    const previous = oldAddresses.get(address.id);
    if (previous && previous.note !== address.note)
      await send(
        client.PATCH('/api/acquisition/addresses/{id}', {
          params: { path: { id: address.id } },
          body: { note: address.note },
        }),
      );
  }
}
