import { describe, expect, it } from 'vitest';
import { matchRoutes } from 'react-router';
import { routeAccess, routeTable } from './route-table';

const matched = (url: string) => {
  const matches = matchRoutes(routeTable, url) ?? [];
  const last = matches.at(-1);
  return { id: last?.route.id, params: last?.params ?? {} };
};

describe('路由表涵蓋現有網址', () => {
  it.each([
    ['/', 'entry'],
    ['/property', 'property'],
    ['/login', 'login'],
    ['/icons', 'icons'],
    ['/monitoring', 'monitoring-overview'],
    ['/monitoring/', 'monitoring-overview'],
    ['/monitoring/alarm-location', 'alarm-location'],
    ['/monitoring/alarms', 'live-alarms'],
    ['/monitoring/alarms/history', 'alarm-history'],
    ['/monitoring/alarms/event', 'alarm-event'],
    ['/monitoring/operation-log', 'operation-log'],
    ['/monitoring/schedules', 'monitoring-schedules'],
    ['/monitoring/schedules/lighting', 'schedule-detail'],
    ['/monitoring/reliability', 'reliability-report'],
    ['/monitoring/subsystems/hvac', 'monitoring-subsystem'],
    ['/monitoring/subsystems/energy/water', 'monitoring-energy-water'],
    ['/engineering', 'engineering-setup'],
    ['/engineering/license', 'license'],
    ['/engineering/device-files', 'device-templates'],
    ['/engineering/subsystems', 'legacy-subsystems'],
    ['/engineering/schedules', 'legacy-schedules'],
    ['/engineering/graphics/reliability', 'reliability-editor'],
    ['/engineering/graphics/lighting', 'graphic-editor'],
    ['/engineering/graphics/energy/water', 'graphic-editor-energy-water'],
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

describe('權限導向', () => {
  it('入口、登入與物業頁不需登入', () => {
    for (const path of ['/', '/login', '/property'])
      expect(routeAccess(path, null)).toBe('allow');
  });

  it('圖例頁未登入時顯示公開版，登入後在工作區內顯示', () => {
    expect(routeAccess('/icons', null)).toBe('public');
    expect(routeAccess('/icons', 'viewer')).toBe('allow');
  });

  it('監控區與工程區未登入時導向登入頁', () => {
    expect(routeAccess('/monitoring', null)).toBe('login');
    expect(routeAccess('/engineering?step=points', 'unknown-role')).toBe(
      'login',
    );
  });

  it('工程區只有工程人員可進入，其他角色顯示無權限', () => {
    expect(routeAccess('/engineering', 'engineer')).toBe('allow');
    expect(routeAccess('/engineering/graphics/hvac', 'operator')).toBe(
      'forbidden',
    );
    expect(routeAccess('/monitoring/alarms', 'viewer')).toBe('allow');
  });
});
