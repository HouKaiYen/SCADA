import { describe, expect, it } from 'vitest';
import {
  actorText,
  auditQuery,
  browserName,
  canViewAudit,
  configOperations,
  loginAction,
  loginActions,
  loginOperationOf,
  operationName,
  recordCategories,
  resultOf,
  type AuditEntry,
} from './audit-records';

const entry = (patch: Partial<AuditEntry>): AuditEntry => ({
  id: '1',
  occurredAt: '2026-12-23T09:00:00Z',
  actor: 'admin',
  operation: 'site.configuration.save',
  target: null,
  targetName: null,
  outcome: '200',
  sourceIp: '192.168.1.20',
  userAgent: null,
  ...patch,
});

/** 送出的控制：點位控制、警報開關、按下虛擬按鍵與套用控制群組。 */
const controlOperations: string[] = [
  'control.execute',
  'control.arming',
  'control.release',
  'control.button',
  'control.group',
];

/** 執行時才決定、不寫在屬性上的操作代碼；圖控備份為舊紀錄仍會出現的代碼。 */
const runtimeOperations = [
  'acquisition.connection.disable',
  'acquisition.connection.enable',
  'acquisition.module.disable',
  'acquisition.module.enable',
  'control.interlock-enable',
  'server.abnormal-end',
  'server.start',
  'server.stop',
  'server.stop-for-restart',
  'control.interlock-disable',
  'control.interlock-pause-all',
  'control.interlock-resume-all',
  'equipment.lock.takeover',
  'graphics.backup-export',
  'graphics.backup-restore',
  'graphics.bundle-export',
  'graphics.bundle-restore',
  'graphics.lock.takeover',
  'schedule.disable',
  'schedule.enable',
];

/** 伺服器程式實際使用的操作代碼；新增操作時漏了中文名稱會在此失敗。 */
function serverOperations() {
  const sources = import.meta.glob<string>(
    '../../../../../src/Scada.Server/Modules/**/*.cs',
    { query: '?raw', import: 'default', eager: true },
  );
  return [
    ...new Set(
      Object.values(sources).flatMap((source) =>
        [...source.matchAll(/AuditedOperation\("([^"]+)"/g)].map(
          ([, code]) => code!,
        ),
      ),
    ),
  ];
}

describe('瀏覽器簡短名稱', () => {
  it.each([
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Chrome 120／Windows',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 Edg/119.0.2151.58',
      'Edge 119／Windows',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
      'Safari 17／macOS',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0',
      'Firefox 121／Windows',
    ],
    [
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      'Chrome 120／Android',
    ],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
      'Safari 17／iOS',
    ],
    ['curl/8.4.0', 'curl 8'],
  ])('%s', (agent, expected) => {
    expect(browserName(agent)).toBe(expected);
  });

  it('沒有或無法辨識時不亂猜', () => {
    expect(browserName(null)).toBe('—');
    expect(browserName('')).toBe('—');
    expect(browserName('???')).toBe('未知瀏覽器');
  });
});

describe('操作中文名稱', () => {
  it('已知代碼顯示中文，未知代碼顯示原文', () => {
    expect(operationName('equipment.points.publish')).toBe('設備點位儲存');
    expect(operationName('site.configuration.save')).toBe('案場配置儲存');
    expect(operationName('acquisition.connection.update')).toBe('通訊連線修改');
    expect(operationName('acquisition.connection.disable')).toBe(
      '通訊連線停用',
    );
    expect(operationName('acquisition.connection.enable')).toBe('通訊連線恢復');
    expect(operationName('acquisition.module.disable')).toBe('通訊模組停用');
    expect(operationName('acquisition.module.enable')).toBe('通訊模組恢復');
    expect(operationName('control.arming')).toBe('警報開關切換');
    expect(operationName('future.thing')).toBe('future.thing');
  });

  it('主機與試用的操作有中文名稱', () => {
    expect(
      [
        'server.restart',
        'startup-setting.update',
        'licensing.trial-renew',
        'licensing.import',
        'server.start',
        'server.stop',
        'server.stop-for-restart',
        'server.abnormal-end',
      ].map(operationName),
    ).toEqual([
      '重新啟動 SCADA',
      '開機自動啟動變更',
      '再次啟用試用',
      '授權匯入',
      '啟動 SCADA',
      '停止 SCADA',
      '停止 SCADA（重新啟動）',
      'SCADA 異常結束',
    ]);
  });

  it('伺服器現有的設定變更操作代碼都有中文名稱', () => {
    // 來自後端 AuditedOperation("…") 與執行期覆寫的操作名稱（登入類 session.* 另計）
    const serverCodes = [...serverOperations(), ...runtimeOperations].filter(
      (code) =>
        !code.startsWith('session.') && !controlOperations.includes(code),
    );
    expect(serverCodes.length).toBeGreaterThan(40);
    expect(serverCodes.filter((code) => operationName(code) === code)).toEqual(
      [],
    );
    expect(configOperations).toEqual(expect.arrayContaining(serverCodes));
  });
});

describe('登入動作', () => {
  it('設定類的控制操作有中文名稱', () => {
    expect(operationName('control.virtual-button-delete')).toBe('虛擬按鍵刪除');
    expect(operationName('control.group-settings')).toBe('控制群組儲存');
  });

  it('登入動作依結果區分成功、失敗與被速率限制，其餘一對一', () => {
    expect(loginAction(entry({ operation: 'session.create' }))).toBe(
      '登入成功',
    );
    expect(
      loginAction(entry({ operation: 'session.create', outcome: '401' })),
    ).toBe('登入失敗');
    expect(
      loginAction(entry({ operation: 'session.create', outcome: '429' })),
    ).toBe('被速率限制');
    expect(loginAction(entry({ operation: 'session.delete' }))).toBe('登出');
    expect(loginAction(entry({ operation: 'session.expire' }))).toBe('逾時');
    expect(loginAction(entry({ operation: 'session.revoke' }))).toBe(
      '工作階段撤銷',
    );
    expect(loginAction(entry({ operation: 'session.reset' }))).toBe(
      '伺服器重啟',
    );
    expect(loginActions).toHaveLength(7);
    expect(loginActions).toContain('被速率限制');
    expect(loginOperationOf('被速率限制')).toBe('session.create');
  });

  it('結果：2xx 成功、429 被速率限制、其餘失敗', () => {
    expect(resultOf(entry({ outcome: '204' }))).toBe('成功');
    expect(resultOf(entry({ outcome: '429' }))).toBe('被速率限制');
    expect(resultOf(entry({ outcome: '403' }))).toBe('失敗');
  });

  it('系統寫入的紀錄顯示為系統', () => {
    expect(actorText('system')).toBe('系統');
    expect(actorText('admin')).toBe('admin');
  });

  it('設定變更的操作選項不含登入與控制命令', () => {
    expect(configOperations).toContain('equipment.points.publish');
    expect(configOperations.some((code) => code.startsWith('session.'))).toBe(
      false,
    );
    expect(configOperations).not.toContain('control.execute');
    expect(configOperations).not.toContain('control.arming');
  });
});

describe('分類顯示權限', () => {
  it('工程人員看得到三類，其他身分與載入中只有操作', () => {
    expect(canViewAudit({ canEngineer: true })).toBe(true);
    expect(canViewAudit({ canEngineer: false })).toBe(false);
    expect(canViewAudit(null)).toBe(false);
    expect(canViewAudit(undefined)).toBe(false);
    expect(recordCategories({ canEngineer: true })).toEqual([
      'operation',
      'value',
      'login',
      'config',
    ]);
    expect(recordCategories({ canEngineer: false })).toEqual([
      'operation',
      'value',
    ]);
    // 免登入查看與身分未知時沒有數值歷史
    expect(recordCategories({ canEngineer: false, visitor: true })).toEqual([
      'operation',
    ]);
    expect(recordCategories(undefined)).toEqual(['operation']);
  });
});

describe('稽核查詢參數', () => {
  it('空條件只帶筆數上限', () => {
    expect(auditQuery({})).toEqual({ limit: 200 });
  });

  it('時間轉為 UTC ISO，帳號與操作原樣帶入', () => {
    const query = auditQuery({
      from: '2026-12-23T17:00',
      to: '2026-12-23T17:30',
      actor: ' admin ',
      operation: 'session.create',
    });
    expect(query).toEqual({
      limit: 200,
      from: new Date('2026-12-23T17:00').toISOString(),
      to: new Date('2026-12-23T17:30').toISOString(),
      actor: 'admin',
      operation: 'session.create',
    });
  });
});
