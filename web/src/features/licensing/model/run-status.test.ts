import { expect, it } from 'vitest';
import { runNotice, type RunStatus } from './run-status';

const normal: RunStatus = {
  running: true,
  trialSeconds: null,
  graceSeconds: null,
  expiresOn: null,
};
const today = new Date(2027, 5, 1);
const notice = (changes: Partial<RunStatus>) =>
  runNotice({ ...normal, ...changes }, today);

it('授權正常時不提醒', () => {
  expect(notice({})).toBeUndefined();
  expect(notice({ expiresOn: '2027-12-31' })).toBeUndefined();
});

it('試用中顯示剩餘時間，最後 10 分鐘加強提醒', () => {
  expect(notice({ trialSeconds: 4800 })).toEqual({
    text: '試用中，剩餘 1 小時 20 分',
    urgent: false,
  });
  expect(notice({ trialSeconds: 600 })).toEqual({
    text: '試用即將結束，剩餘 10 分',
    urgent: true,
  });
});

it('試用結束時說明已停止與做法', () => {
  expect(notice({ running: false, trialSeconds: 0 })?.text).toMatch(
    /監控與控制已停止.*重新啟動軟體或插上授權隨身碟/,
  );
});

it('隨身碟移除與即將到期', () => {
  expect(notice({ graceSeconds: 62 * 3600 })?.text).toBe(
    '授權隨身碟已移除，還可使用 62 小時 0 分',
  );
  expect(notice({ expiresOn: '2027-06-11' })?.text).toBe(
    '授權將在 10 天後到期',
  );
});
