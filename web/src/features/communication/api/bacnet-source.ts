import { api, send } from '@/shared/api';
import { isBacnet, type Address, type BacnetDevice } from '../model/address';
import type { BacnetArea } from '../model/bacnet-objects';
import type { CommunicationData } from '../model/communication-data';
import { asLinkStatus, list, record } from './communication-values';

type Client = typeof api;

/** 伺服器保存的 BACnet/IP 設備與其物件。 */
export type BacnetState = {
  readonly modules: readonly BacnetDevice[];
  readonly addresses: readonly Address[];
};

/** 讀取 BACnet 設備與目前的通訊狀態，不含物件。 */
export async function loadBacnetDevices(
  client: Client = api,
): Promise<BacnetDevice[]> {
  return list(await send(client.GET('/api/acquisition/bacnet-devices'))).map(
    (item) => {
      const row = record(item);
      const status = asLinkStatus(row.status);
      return {
        id: String(row.id),
        protocol: 'bacnetIp',
        name: String(row.name),
        host: String(row.host),
        port: Number(row.port),
        roundPauseMs: Number(row.roundPauseMs),
        online: status !== 'offline',
        status,
      };
    },
  );
}

/** 讀取伺服器上的 BACnet 設備與全部物件。 */
export async function loadBacnetState(
  client: Client = api,
): Promise<BacnetState> {
  const modules = await loadBacnetDevices(client);
  const addresses = await Promise.all(
    modules.map(async ({ id }) =>
      list(
        await send(
          client.GET('/api/acquisition/bacnet-devices/{id}/objects', {
            params: { path: { id } },
          }),
        ),
      ).map((item): Address => {
        const row = record(item);
        return {
          id: String(row.id),
          moduleId: id,
          area: String(row.type) as BacnetArea,
          offset: Number(row.instance),
          note: String(row.note ?? ''),
        };
      }),
    ),
  );
  return { modules, addresses: addresses.flat() };
}

/** 通訊資料中的 BACnet 部分。 */
function bacnetPart(data: CommunicationData) {
  const modules = data.modules.filter(isBacnet);
  const ids = new Set(modules.map(({ id }) => id));
  return {
    modules,
    addresses: data.addresses.filter(({ moduleId }) => ids.has(moduleId)),
  };
}

const byId = <T extends { id: string }>(items: readonly T[]) =>
  new Map(items.map((item) => [item.id, item]));
const deviceBody = ({ name, host, port, roundPauseMs }: BacnetDevice) => ({
  name,
  host,
  port,
  roundPauseMs,
});
const maxBatch = 500;

/**
 * 把畫面上修改前後的差異送到伺服器：先刪除（物件、設備），再新增與修改（設備、物件）。
 * 識別碼由前端產生，點位引用物件時不必等伺服器回覆。
 */
export async function syncBacnet(
  before: CommunicationData,
  after: CommunicationData,
  client: Client = api,
) {
  const old = bacnetPart(before);
  const next = bacnetPart(after);
  const oldDevices = byId(old.modules);
  const nextDevices = byId(next.modules);
  const oldObjects = byId(old.addresses);
  const nextObjects = byId(next.addresses);

  // 設備一併刪除其物件，所以已刪除設備的物件不必逐一刪除
  for (const { id, moduleId } of old.addresses)
    if (!nextObjects.has(id) && nextDevices.has(moduleId))
      await send(
        client.DELETE('/api/acquisition/bacnet-objects/{id}', {
          params: { path: { id } },
        }),
      );
  for (const { id } of old.modules)
    if (!nextDevices.has(id))
      await send(
        client.DELETE('/api/acquisition/bacnet-devices/{id}', {
          params: { path: { id } },
        }),
      );

  for (const device of next.modules) {
    const previous = oldDevices.get(device.id);
    const body = deviceBody(device);
    if (!previous)
      await send(
        client.POST('/api/acquisition/bacnet-devices', {
          body: { id: device.id, ...body },
        }),
      );
    else if (JSON.stringify(deviceBody(previous)) !== JSON.stringify(body))
      await send(
        client.PUT('/api/acquisition/bacnet-devices/{id}', {
          params: { path: { id: device.id } },
          body,
        }),
      );
  }

  for (const device of next.modules) {
    const created = next.addresses.filter(
      ({ id, moduleId }) => moduleId === device.id && !oldObjects.has(id),
    );
    for (let start = 0; start < created.length; start += maxBatch)
      await send(
        client.POST('/api/acquisition/bacnet-devices/{id}/objects', {
          params: { path: { id: device.id } },
          body: {
            objects: created
              .slice(start, start + maxBatch)
              .map(({ id, area, offset, note }) => ({
                id,
                type: area,
                instance: offset,
                note,
              })),
          },
        }),
      );
  }
  for (const { id, note } of next.addresses) {
    const previous = oldObjects.get(id);
    if (previous && previous.note !== note)
      await send(
        client.PATCH('/api/acquisition/bacnet-objects/{id}', {
          params: { path: { id } },
          body: { note },
        }),
      );
  }
}
