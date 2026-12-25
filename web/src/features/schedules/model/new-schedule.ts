import { newGuid } from '@/shared/lib';
import type { Schedule } from '../api/schedule-api';

/** 尚未存到伺服器的新排程；第一次儲存或發布時建立。 */
export const emptySchedule = (name: string): Schedule => ({
  id: newGuid(),
  name,
  revision: 0,
  enabled: false,
  hasDraft: true,
  targets: [],
  draft: {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [],
    entries: [{ time: '08:00', values: [] }],
    holidays: [],
  },
});
