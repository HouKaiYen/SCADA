import { allows, type Grants } from '@/features/auth';
import type { Equipment, Point } from './equipment';

/** 目前登入者可在畫面上操作哪些控制；伺服器仍會逐次檢查。 */
export type ControlPermission = {
  readonly point: (equipment: Equipment, point: Point) => boolean;
  /** 警報開關的開與關都會改變保全狀態，須同時具備啟動與停止權限 */
  readonly arming: (equipment: Equipment) => boolean;
};

/** 工程區預覽：只呈現畫面，不送出命令。 */
export const previewPermission: ControlPermission = {
  point: () => true,
  arming: () => true,
};

/** 與伺服器相同：開關為啟動或停止，數值與代碼對照為調整設定值。 */
export function controlPermission(
  grants: Grants | undefined,
): ControlPermission {
  const can = (action: string, { id, subsystemId }: Equipment) =>
    allows(grants, action, { subsystemId, equipmentId: id });
  return {
    point: (equipment, { decode }) =>
      decode.kind === 'bit' || decode.kind === 'registerBit'
        ? can('controlStart', equipment) || can('controlStop', equipment)
        : can('controlSetpoint', equipment),
    arming: (equipment) =>
      can('controlStart', equipment) && can('controlStop', equipment),
  };
}
