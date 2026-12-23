import {
  api,
  ConflictError,
  ForbiddenError,
  send,
  ServerError,
} from '@/shared/api';
import type { Point } from '../model/equipment';
import { codeControl } from '../model/code-control';

type Client = typeof api;

/** 對可控制的點位送出控制值；沒有控制權限、設備未回應或被新指令取代時丟出錯誤。 */
export async function controlPoint(
  pointId: string,
  value: number,
  client: Client = api,
) {
  await send(
    client.POST('/api/points/{pointId}/commands', {
      params: { path: { pointId } },
      body: { value },
    }),
  );
}

/** 開關要送出的值：代碼控制送開或關的代碼，數位點位送 1 或 0。 */
export function switchValue(point: Point, on: boolean): number {
  const control = codeControl(point);
  return control?.kind === 'switch'
    ? Number((on ? control.on : control.off).code)
    : on
      ? 1
      : 0;
}

/** 控制失敗的說明，可直接顯示。 */
export function controlFailure(error: unknown): string {
  if (error instanceof ForbiddenError) return '沒有控制這個點位的權限。';
  if (error instanceof ConflictError) return '指令已被新的指令取代。';
  if (error instanceof ServerError) return '設備沒有回應，指令未送達。';
  return '控制失敗，請稍後再試。';
}
