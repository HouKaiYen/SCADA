import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router';
import {
  redirectTarget,
  routeAccess,
  routeTable,
  needsEngineeringData,
  linkShown,
} from './route-table';

const matched = (url: string) => {
  const matches = matchRoutes(routeTable, url) ?? [];
  const last = matches.at(-1);
  return { id: last?.route.id, params: last?.params ?? {} };
};

describe('路由表涵蓋現有網址', () => {
  it.each([
    ['/', 'entry'],
    ['/login', 'login'],
    ['/change-password', 'change-password'],
    ['/property', 'not-found'],
    ['/icons', 'icons'],
    ['/monitoring', 'monitoring-overview'],
    ['/monitoring/', 'monitoring-overview'],
    ['/monitoring/alarm-location', 'alarm-location'],
    ['/monitoring/alarms', 'live-alarms'],
    ['/monitoring/alarms/history', 'alarm-history'],
    ['/monitoring/alarms/event', 'alarm-event'],
    ['/monitoring/records', 'records'],
    ['/monitoring/reports', 'reports'],
    ['/monitoring/communication', 'communication-status'],
    ['/monitoring/schedules', 'monitoring-schedules'],
    ['/monitoring/schedules/lighting', 'schedule-detail'],
    ['/monitoring/reliability', 'reliability-report'],
    ['/monitoring/subsystems/hvac', 'monitoring-subsystem'],
    ['/monitoring/subsystems/energy/water', 'monitoring-energy-water'],
    ['/engineering', 'engineering-setup'],
    ['/engineering/license', 'license'],
    ['/engineering/system', 'system-settings'],
    ['/engineering/system/versions', 'config-versions'],
    ['/engineering/system/backup', 'full-backup'],
    ['/engineering/versions', 'legacy-versions'],
    ['/engineering/tariffs', 'legacy-tariffs'],
    ['/engineering/device-files', 'device-templates'],
    ['/engineering/subsystems', 'legacy-subsystems'],
    ['/engineering/schedules', 'legacy-schedules'],
    ['/engineering/graphics/reliability', 'reliability-editor'],
    ['/engineering/graphics/lighting', 'graphic-editor'],
    ['/engineering/graphics/energy/water', 'graphic-editor-energy-water'],
    ['/engineering/graphics/energy/tariffs', 'tariff-rates'],
    ['/nowhere', 'not-found'],
    ['/monitoring/unknown/page', 'not-found'],
  ])('%s → %s', (url, id) => {
    expect(matched(url).id).toBe(id);
  });

  it('子系統頁帶出子系統 id，查詢參數不影響比對', () => {
    expect(matched('/monitoring/subsystems/fire?page=3F&from=alarm')).toEqual({
      id: 'monitoring-subsystem',
      params: { subsystemId: 'fire' },
    });
    expect(matched('/engineering/graphics/hvac').params).toEqual({
      subsystemId: 'hvac',
    });
  });
});

const operator = { canEngineer: false };
const engineer = { canEngineer: true };

describe('權限導向', () => {
  it('入口與登入頁不需登入', () => {
    for (const path of ['/', '/login'])
      expect(routeAccess(path, null)).toBe('allow');
  });

  it('圖例頁未登入時顯示公開版，登入後在工作區內顯示', () => {
    expect(routeAccess('/icons', null)).toBe('public');
    expect(routeAccess('/icons', operator)).toBe('allow');
  });

  it('監控區、工程區與換密碼未登入時導向登入頁', () => {
    expect(routeAccess('/monitoring', null)).toBe('login');
    expect(routeAccess('/engineering?step=points', null)).toBe('login');
    expect(routeAccess('/change-password', null)).toBe('login');
  });

  it('工程區依伺服器權限，沒有權限顯示無工程區權限', () => {
    expect(routeAccess('/engineering', engineer)).toBe('allow');
    expect(routeAccess('/engineering/graphics/hvac', operator)).toBe(
      'forbidden',
    );
    expect(routeAccess('/monitoring/alarms', operator)).toBe('allow');
  });
});

describe('登入後返回的網址', () => {
  it('只接受站內路徑，其餘回到預設頁', () => {
    expect(
      redirectTarget('/monitoring/subsystems/hvac?page=3F', '/monitoring'),
    ).toBe('/monitoring/subsystems/hvac?page=3F');
    for (const unsafe of [
      null,
      '',
      'https://evil.test',
      '//evil.test',
      '/\\evil.test',
      '/\t/evil.test',
      '/\n/evil.test',
      '/login',
    ])
      expect(redirectTarget(unsafe, '/monitoring')).toBe('/monitoring');
  });
});

describe('僅供查看時進入工程區', () => {
  const expired = { canEngineer: true, viewOnly: true };

  it('先要求重新登入', () => {
    expect(routeAccess('/engineering?step=pages', expired)).toBe('relogin');
    expect(routeAccess('/engineering/license', expired, '/engineering')).toBe(
      'relogin',
    );
  });

  it('到期時已開著的工程頁面保留', () => {
    expect(
      routeAccess('/engineering/license', expired, '/engineering/license'),
    ).toBe('allow');
  });

  it('監控區照常查看', () => {
    expect(routeAccess('/monitoring', expired)).toBe('allow');
  });
});

describe('免登入查看的訪客', () => {
  const visitor = {
    canEngineer: false,
    visitor: true,
    viewableSubsystems: ['ventilation'],
  };

  it('只能進監控總覽、警報、排程、紀錄與開放的子系統', () => {
    for (const path of [
      '/monitoring',
      '/monitoring/alarms',
      '/monitoring/alarms/history',
      '/monitoring/alarms/event?id=1',
      '/monitoring/alarm-location',
      '/monitoring/records',
      '/monitoring/schedules',
      '/monitoring/subsystems/ventilation?page=2',
      '/icons',
    ])
      expect(routeAccess(path, visitor), path).toBe('allow');
  });

  it('其他頁面與未開放的子系統要求登入', () => {
    for (const path of [
      '/monitoring/communication',
      '/monitoring/reliability',
      '/monitoring/subsystems/lighting',
      '/monitoring/subsystems/energy/water',
      '/engineering',
      '/change-password',
    ])
      expect(routeAccess(path, visitor), path).toBe('login');
  });
});

describe('完整設備資料的載入', () => {
  it('即時監控頁面只載入目前頁面的內容', () => {
    for (const path of [
      '/monitoring',
      '/monitoring/',
      '/monitoring/alarms',
      '/monitoring/alarms/event',
      '/monitoring/alarm-location',
      '/monitoring/communication',
      '/monitoring/subsystems/hvac',
      '/monitoring/subsystems/energy/water',
    ])
      expect(needsEngineeringData(path), path).toBe(false);
  });

  it('工程頁面與要從全部設備中選擇的頁面載入完整資料', () => {
    for (const path of [
      '/engineering',
      '/engineering/graphics/hvac',
      '/monitoring/alarms/history',
      '/monitoring/records',
      '/monitoring/reports',
      '/monitoring/schedules',
      '/monitoring/schedules/lighting',
      '/monitoring/reliability',
      '/monitoring/new-page',
    ])
      expect(needsEngineeringData(path), path).toBe(true);
  });
});

describe('監控連結', () => {
  it('訪客只列出可開的頁面，登入者全部列出', () => {
    const visitor = { visitor: true };
    expect(linkShown(visitor, '/monitoring/records')).toBe(true);
    expect(linkShown(visitor, '/monitoring/communication')).toBe(false);
    expect(linkShown(visitor, '/monitoring/reports')).toBe(false);
    expect(linkShown({}, '/monitoring/reports')).toBe(true);
    expect(linkShown(undefined, '/monitoring/reports')).toBe(true);
  });
});
