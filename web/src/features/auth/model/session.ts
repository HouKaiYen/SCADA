/** 目前登入的身分與 SCADA 可用操作（依伺服器的權限查詢與能力查詢）。 */
export type Session = {
  readonly username: string;
  readonly roleId: string | null;
  readonly roleLabel: string;
  /** 可執行設備控制 */
  readonly canControl: boolean;
  /** 可進入工程區（工程人員） */
  readonly canEngineer: boolean;
  /** 可管理角色與帳號（工程人員） */
  readonly manageRoles: boolean;
  /** 可查看的子系統代碼；null 代表不受限（工程人員），可靠度分析也僅限不受限者。 */
  readonly viewableSubsystems: readonly string[] | null;
  /** 登入已到期：畫面仍可查看，操作與工程區要先重新登入 */
  readonly viewOnly: boolean;
  /** 距離登入到期的秒數；已到期為 0 */
  readonly expiresInSeconds: number;
  /** 仍使用初始密碼，登入後先進入換密碼畫面 */
  readonly passwordChangeRecommended: boolean;
  /** 未登入、在內部網路免登入查看：只能查看開放的子系統 */
  readonly visitor?: boolean;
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

/** 該身分可否查看某子系統；沒有身分（載入中、未登入）一律不可。 */
export function canViewSubsystem(
  session: Session | null | undefined,
  id: string,
) {
  if (!session) return false;
  return (
    session.viewableSubsystems === null ||
    session.viewableSubsystems.includes(id)
  );
}

/** 可靠度分析不屬於任何子系統授權，暫時僅限不受限的身分（工程人員）。 */
export function canViewReliability(session: Session | null | undefined) {
  return session?.viewableSubsystems === null;
}
