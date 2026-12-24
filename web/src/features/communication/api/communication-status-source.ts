import { api, send } from '@/shared/api';
import { parseStatus, type ServerConnection } from '../model/comm-status';

/** 全部 Modbus 連線與模組的通訊狀態；任何已登入者可讀。 */
export async function loadCommunicationStatus(): Promise<ServerConnection[]> {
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

/** 停用或恢復模組。 */
export async function setModuleEnabled(id: string, enabled: boolean) {
  await send(
    api.PATCH('/api/communication-status/modules/{id}', {
      params: { path: { id } },
      body: { enabled },
    }),
  );
}
