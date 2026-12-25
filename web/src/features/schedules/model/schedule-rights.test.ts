import { describe, expect, it } from 'vitest';
import type { Grants } from '@/features/auth';
import { scheduleRights } from './schedule-rights';

const light = { subsystemId: 'lighting', equipmentId: 'e1' };
const fan = { subsystemId: 'hvac', equipmentId: 'e2' };
const grants = (patch: Partial<Grants>): Grants => ({
  fullAccess: false,
  subsystems: [],
  devices: [],
  ...patch,
});

describe('排程權限', () => {
  it('工程人員全部可以', () => {
    expect(scheduleRights(grants({ fullAccess: true }), [light, fan])).toEqual({
      editTime: true,
      publish: true,
    });
  });

  it('只有查看權時不能改也不能發布；載入前同樣不可', () => {
    const viewer = grants({
      subsystems: [{ id: 'lighting', actions: ['view'] }],
    });
    expect(scheduleRights(viewer, [light])).toEqual({
      editTime: false,
      publish: false,
    });
    expect(scheduleRights(undefined, [light])).toEqual({
      editTime: false,
      publish: false,
    });
  });

  it('全部控制對象都有權限才可以', () => {
    const chair = grants({
      subsystems: [
        {
          id: 'lighting',
          actions: ['view', 'scheduleTime', 'schedulePublish'],
        },
        { id: 'hvac', actions: ['view', 'scheduleTime'] },
      ],
    });
    expect(scheduleRights(chair, [light])).toEqual({
      editTime: true,
      publish: true,
    });
    expect(scheduleRights(chair, [light, fan])).toEqual({
      editTime: true,
      publish: false,
    });
  });

  it('設備有例外時只依例外的動作', () => {
    const excluded = grants({
      subsystems: [
        {
          id: 'lighting',
          actions: ['view', 'scheduleTime', 'schedulePublish'],
        },
      ],
      devices: [{ equipmentId: 'e1', actions: [] }],
    });
    expect(scheduleRights(excluded, [light])).toEqual({
      editTime: false,
      publish: false,
    });
  });
});
