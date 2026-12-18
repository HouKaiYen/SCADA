import { subsystems } from '@/features/subsystems';

export const subsystemIds = subsystems.map(({ id }) => id);
export const subsystemName = (id: string) =>
  subsystems.find((item) => item.id === id)?.name ?? id;

let counter = 0;
/** 新角色的代號：小寫英數字，伺服器只接受 a-z、0-9 與連字號。 */
export const createAccountId = () =>
  `x${Date.now().toString(36)}${(counter += 1)}`;
