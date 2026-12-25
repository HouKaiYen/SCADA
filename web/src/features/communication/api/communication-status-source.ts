import { api, send } from '@/shared/api';
import { parseStatus, type CommunicationStatus } from '../model/comm-status';

/** 全部 Modbus 連線、模組與 BACnet 設備的通訊狀態；任何已登入者可讀。 */
export async function loadCommunicationStatus(): Promise<CommunicationStatus> {
  return parseStatus(await send(api.GET('/api/communication-status')));
}

/** 停用或恢復連線；立即生效，不需確認。 */
export async function setConnectionEnabled(id: string, enabled: boolean) {
  await send(
    api.PATCH('/api/communication-status/connections/{id}', {
      params: { path: { id } },
      body: { enabled },
    }),
  );
}

/** 停用或恢復 BACnet 設備。 */
export async function setBacnetDeviceEnabled(id: string, enabled: boolean) {
  await send(
    api.PATCH('/api/communication-status/bacnet-devices/{id}', {
      params: { path: { id } },
      body: { enabled },
    }),
  );
}

/** 停用或恢復模組。 */
export async function setModuleEnabled(id: string, enabled: boolean) {
  await send(
    api.PATCH('/api/communication-status/modules/{id}', {
      params: { path: { id } },
      body: { enabled },
    }),
  );
}
