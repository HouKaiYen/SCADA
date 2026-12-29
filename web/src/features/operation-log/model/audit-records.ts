/** 伺服器稽核紀錄（GET /api/audit）一筆；控制命令列沒有來源 IP 與瀏覽器。 */
export type AuditEntry = {
  readonly id: string;
  readonly occurredAt: string;
  readonly actor: string;
  readonly operation: string;
  readonly target: string | null;
  /** 對象目前的名稱（查詢時由伺服器解析）；已刪除為「已刪除（識別碼前 8 碼）」，無法解析時為 null，畫面改顯示 target。 */
  readonly targetName: string | null;
  /** 一般稽核為 HTTP 狀態碼文字；控制命令為結果文字 */
  readonly outcome: string;
  readonly sourceIp: string | null;
  readonly userAgent: string | null;
};

/** 稽核查詢一次最多取回的筆數（伺服器上限）；取回筆數等於此值時，可能還有更舊的紀錄沒列出。 */
export const auditLimit = 200;

export type RecordCategory = 'operation' | 'value' | 'login' | 'config';

export const categoryNames: Record<RecordCategory, string> = {
  operation: '操作',
  value: '數值',
  login: '登入',
  config: '設定變更',
};

/** 稽核查閱需工程人員權限；沒有身分（載入中、未登入）一律不可。 */
export const canViewAudit = (
  session: { readonly canEngineer: boolean } | null | undefined,
) => session?.canEngineer === true;

/** 該身分看得到的分類：登入與設定變更限工程人員，數值歷史需有帳號。 */
export const recordCategories = (
  session:
    | { readonly canEngineer: boolean; readonly visitor?: boolean }
    | null
    | undefined,
): RecordCategory[] => {
  if (!session || session.visitor) return ['operation'];
  return canViewAudit(session)
    ? ['operation', 'value', 'login', 'config']
    : ['operation', 'value'];
};

const loginActionCodes = {
  登入成功: 'session.create',
  登入失敗: 'session.create',
  被速率限制: 'session.create',
  登出: 'session.delete',
  逾時: 'session.expire',
  工作階段撤銷: 'session.revoke',
  伺服器重啟: 'session.reset',
} as const;

export type LoginAction = keyof typeof loginActionCodes;
export const loginActions = Object.keys(loginActionCodes) as LoginAction[];
export const loginOperationOf = (action: LoginAction) =>
  loginActionCodes[action];

const succeeded = (outcome: string) => /^2\d\d$/.test(outcome);

export function loginAction(entry: AuditEntry): LoginAction {
  switch (entry.operation) {
    case 'session.create':
      return succeeded(entry.outcome)
        ? '登入成功'
        : entry.outcome === '429'
          ? '被速率限制'
          : '登入失敗';
    case 'session.delete':
      return '登出';
    case 'session.expire':
      return '逾時';
    case 'session.revoke':
      return '工作階段撤銷';
    default:
      return '伺服器重啟';
  }
}

export const resultOf = (entry: AuditEntry) =>
  succeeded(entry.outcome)
    ? '成功'
    : entry.outcome === '429'
      ? '被速率限制'
      : '失敗';

export const actorText = (actor: string) =>
  actor === 'system' ? '系統' : actor;

const operationNames: Record<string, string> = {
  'record.export': '匯出',
  'account.create': '帳號新增',
  'account.password-change': '自行更換密碼',
  'account.password-reset': '重設帳號密碼',
  'acquisition.connection.create': '通訊連線新增',
  'acquisition.connection.update': '通訊連線修改',
  'acquisition.connection.delete': '通訊連線刪除',
  'acquisition.connection.disable': '通訊連線停用',
  'acquisition.connection.enable': '通訊連線恢復',
  'acquisition.connection.availability': '通訊連線停用或恢復',
  'acquisition.module.create': '通訊模組新增',
  'acquisition.module.update': '通訊模組修改',
  'acquisition.module.delete': '通訊模組刪除',
  'acquisition.module.disable': '通訊模組停用',
  'acquisition.module.enable': '通訊模組恢復',
  'acquisition.module.availability': '通訊模組停用或恢復',
  'acquisition.bacnetDevice.disable': 'BACnet 設備停用',
  'acquisition.bacnetDevice.enable': 'BACnet 設備恢復',
  'acquisition.bacnetDevice.availability': 'BACnet 設備停用或恢復',
  'acquisition.address.create': '通訊位址新增',
  'acquisition.address.update': '通訊位址修改',
  'acquisition.address.delete': '通訊位址刪除',
  'acquisition.bacnetDevice.create': 'BACnet 設備新增',
  'acquisition.bacnetDevice.update': 'BACnet 設備修改',
  'acquisition.bacnetDevice.delete': 'BACnet 設備刪除',
  'acquisition.bacnetObject.create': 'BACnet 物件新增',
  'acquisition.bacnetObject.update': 'BACnet 物件修改',
  'acquisition.bacnetObject.delete': 'BACnet 物件刪除',
  'acquisition.device-import': '設備匯入',
  'equipment.point-table-import': '點表匯入',
  'control.interlock-settings': '連鎖設定儲存',
  'device-template.save': '設備設定檔儲存',
  'communication-module-template.save': '通訊模組設定檔儲存',
  'communication-module-template.delete': '通訊模組設定檔刪除',
  'device-template.delete': '設備設定檔刪除',
  'control.virtual-button-settings': '虛擬按鍵儲存',
  'control.virtual-button-delete': '虛擬按鍵刪除',
  'control.group-settings': '控制群組儲存',
  'control.group-delete': '控制群組刪除',
  'control.interlock-publish': '連動發布',
  'control.interlock-update': '連動更新',
  'control.interlock-enable': '連動啟用',
  'control.interlock-disable': '連動停用',
  'control.interlock-delete': '連動刪除',
  'control.interlock-switch': '連動全部暫停或恢復',
  'control.interlock-pause-all': '連動全部暫停',
  'control.interlock-resume-all': '連動恢復運作',
  'alarm.acknowledge': '警報確認',
  'alarm.acknowledge-all': '警報全部確認',
  'alarm.groups.save': '警報群組儲存',
  'alarm.reactions.save': '警報反應儲存',
  'camera.save': '攝影機儲存',
  'config.version.create': '專案存檔',
  'config.version.delete': '專案存檔刪除',
  'config.version.export': '專案檔匯出',
  'config.version.import': '專案檔匯入',
  'config.restore': '專案存檔還原',
  'camera.delete': '攝影機刪除',
  'camera.preview': '影像來源預覽',
  'camera.preview-close': '影像來源預覽關閉',
  'camera.elevator-save': '車廂監視器儲存',
  'energy.demand-shedding-settings': '需量卸載設定儲存',
  'energy.demand-shedding-enable': '啟用需量卸載',
  'energy.demand-shedding-disable': '停用需量卸載',
  'energy.meter-settings': '水電表設定儲存',
  'energy.sampling-defaults': '水電表儲存週期預設值儲存',
  'energy.virtual-meter-settings': '虛擬電表儲存',
  'energy.virtual-meter-delete': '虛擬電表刪除',
  'energy.tariff-settings': '電價水價設定儲存',
  'energy.tariff-rate-create': '費率版本新增',
  'energy.tariff-rate-update': '費率版本修改',
  'energy.tariff-rate-delete': '費率版本刪除',
  'energy.card-order': '能源卡片順序儲存',
  'equipment.create': '設備新增',
  'equipment.update': '設備修改',
  'equipment.delete': '設備刪除',
  'equipment.points.publish': '設備點位儲存',
  'equipment.lock.takeover': '設備編輯鎖接手',
  'graphics.lock.takeover': '圖控編輯鎖接手',
  'graphics.backup-export': '圖控備份匯出',
  'graphics.backup-restore': '圖控備份還原',
  'graphics.bundle-export': '圖控包匯出',
  'graphics.bundle-restore': '圖控包還原',
  'graphics.layout-save': '圖控版面儲存',
  'graphics.settings-save': '圖控設定儲存',
  'licensing.import': '授權匯入',
  'licensing.read': '授權資料查閱被拒',
  'licensing.trial-renew': '再次啟用試用',
  'server.abnormal-end': 'SCADA 異常結束',
  'server.restart': '重新啟動 SCADA',
  'server.start': '啟動 SCADA',
  'server.stop': '停止 SCADA',
  'server.stop-for-restart': '停止 SCADA（重新啟動）',
  'startup-setting.update': '開機自動啟動變更',
  'point.activation': '點位啟用變更',
  'point.binding-import': '點位綁定匯入',
  'point.decode': '點位解碼設定',
  'point.rebind': '點位重新綁定',
  'role.assign': '帳號角色指派',
  'role.delete': '角色刪除',
  'role.save': '角色儲存',
  'schedule.delete': '排程刪除',
  'schedule.disable': '排程停用',
  'schedule.edit': '排程編輯',
  'schedule.enable': '排程啟用',
  'schedule.publish': '排程發布',
  'schedule.update': '排程更新',
  'site.configuration.save': '案場配置儲存',
  'history-retention.save': '歷史保存期限儲存',
  'site.name.save': '案場名稱儲存',
  'site.public-view.save': '免登入查看儲存',
  'site.plan.upload': '案場平面圖上傳',
};

/** 操作代碼的中文名稱；沒有對照時顯示原代碼。 */
/** 控制命令的操作代碼（屬「操作」類，不列入設定變更的選項）。 */
const controlOperationNames: Record<string, string> = {
  'control.arming': '警報開關切換',
  'control.release': '交還設備自動控制',
};

export const operationName = (operation: string) =>
  operationNames[operation] ?? controlOperationNames[operation] ?? operation;

/** 設定變更類可選的操作（已知代碼）。 */
export const configOperations = Object.keys(operationNames);

const systems: [RegExp, string][] = [
  [/iPhone|iPad|iPod/, 'iOS'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Mac OS X|Macintosh/, 'macOS'],
  [/Linux|X11/, 'Linux'],
];

const browsers: [RegExp, string][] = [
  [/Edg(?:e|A|iOS)?\/(\d+)/, 'Edge'],
  [/OPR\/(\d+)/, 'Opera'],
  [/Firefox\/(\d+)/, 'Firefox'],
  [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'],
  [/Version\/(\d+)[^]*Safari\//, 'Safari'],
];

/** 由 User-Agent 取簡短名稱，例如「Chrome 120／Windows」；完整內容另行顯示。 */
export function browserName(userAgent: string | null | undefined) {
  if (!userAgent) return '—';
  const system = systems.find(([pattern]) => pattern.test(userAgent))?.[1];
  for (const [pattern, name] of browsers) {
    const match = pattern.exec(userAgent);
    if (match) return `${name} ${match[1]}${system ? `／${system}` : ''}`;
  }
  const product = /^([A-Za-z][\w.-]*)\/(\d+)/.exec(userAgent);
  if (product && product[1] !== 'Mozilla') {
    return `${product[1]} ${product[2]}${system ? `／${system}` : ''}`;
  }
  return '未知瀏覽器';
}

export type AuditFilter = {
  /** datetime-local 的值（本機時間） */
  readonly from?: string;
  readonly to?: string;
  readonly actor?: string;
  readonly operation?: string;
  /** 伺服器端分類：session 為登入類，config 為設定變更類 */
  readonly category?: 'session' | 'config' | 'system';
};

/** GET /api/audit 的查詢參數；時間為 [from, to)，轉成 UTC。 */
export function auditQuery(filter: AuditFilter) {
  const actor = filter.actor?.trim();
  return {
    limit: auditLimit,
    ...(filter.from && { from: new Date(filter.from).toISOString() }),
    ...(filter.to && { to: new Date(filter.to).toISOString() }),
    ...(actor && { actor }),
    ...(filter.operation && { operation: filter.operation }),
    ...(filter.category && { category: filter.category }),
  };
}
