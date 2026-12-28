import { expect, it } from 'vitest';
import { showsAlarmNotice } from './alarm-notice-pages';

it('除了工程工作區，每一頁都顯示警報通知', () => {
  for (const path of [
    '/monitoring',
    '/monitoring/schedules',
    '/monitoring/subsystems/hvac',
    '/icons',
    '/engineering/system',
    '/engineering/system/versions',
    '/engineering/system/backup',
    '/engineering/device-files',
  ])
    expect(showsAlarmNotice(path), path).toBe(true);
  for (const path of [
    '/engineering',
    '/engineering/graphics/hvac',
    '/engineering/graphics/energy/tariffs',
    '/engineering/schedules',
  ])
    expect(showsAlarmNotice(path), path).toBe(false);
});
