/** 目前登入的身分與 SCADA 可用操作（依伺服器的權限查詢與能力查詢）。 */
export type Session = {
  readonly username: string;
  readonly roleId: string | null;
  readonly roleLabel: string;
  /** 可執行設備控制 */
  readonly canControl: boolean;
  /** 可進入工程區（管理員與工程人員） */
  readonly canEngineer: boolean;
  /** 可管理角色與帳號（管理員） */
  readonly manageRoles: boolean;
  /** 仍使用初始密碼，登入後先進入換密碼畫面 */
  readonly passwordChangeRecommended: boolean;
};

const builtInRoles: Record<string, string> = {
  administrator: '管理員',
  engineer: '工程人員',
  operator: '操作員',
  viewer: '唯讀',
};

/** 角色顯示名稱；自訂角色顯示其代號。 */
export const roleLabel = (roleId: string | null) =>
  roleId === null ? '未指派角色' : (builtInRoles[roleId] ?? roleId);

let actor = '未登入';

/** 登入或身分改變時由應用程式設定，供操作紀錄記錄操作者。 */
export function setCurrentActor(session: Session | null) {
  actor = session ? `${session.username}（${session.roleLabel}）` : '未登入';
}

/** 目前的操作者，例如「admin（管理員）」，記入控制與編輯紀錄。 */
export function currentActor() {
  return actor;
}
