import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { onIdentityReset } from '@/shared/api';
import {
  forgetIdentityData,
  forgetSession,
  handleUnauthorized,
} from './identity-data';
import { grantsQuery, sessionQuery } from './session-queries';

const signedInAs = (session: object) => {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, session as never);
  client.setQueryData(grantsQuery.queryKey, {
    fullAccess: true,
    subsystems: [],
    devices: [],
  });
  client.setQueryData(['alarms'], ['畫面上的警報']);
  return client;
};
const stored = vi.fn();
onIdentityReset(stored);

it('換身分時清除前一位的資料與控制權限，只保留目前的身分', () => {
  const client = signedInAs({ visitor: true });
  stored.mockClear();
  forgetIdentityData(client);
  expect(client.getQueryData(sessionQuery.queryKey)).toEqual({ visitor: true });
  expect(client.getQueryData(grantsQuery.queryKey)).toBeUndefined();
  expect(client.getQueryData(['alarms'])).toBeUndefined();
  expect(stored).toHaveBeenCalledOnce();
});

it('登出時連身分與記憶體中的資料一併清除', () => {
  const client = signedInAs({ username: 'admin' });
  stored.mockClear();
  forgetSession(client);
  expect(client.getQueryData(sessionQuery.queryKey)).toBeUndefined();
  expect(stored).toHaveBeenCalledOnce();
});

it('訪客碰到不能看的功能時只重新確認身分，畫面與資料都留著', () => {
  const client = signedInAs({ visitor: true });
  const leave = vi.fn();
  handleUnauthorized(client, leave);
  expect(leave).not.toHaveBeenCalled();
  expect(client.getQueryData(['alarms'])).toEqual(['畫面上的警報']);
  expect(client.getQueryState(sessionQuery.queryKey)?.isInvalidated).toBe(true);
});

it('有帳號者登入失效時清除資料並回登入頁', () => {
  const client = signedInAs({ username: 'admin' });
  const leave = vi.fn();
  handleUnauthorized(client, leave);
  expect(leave).toHaveBeenCalledOnce();
  expect(client.getQueryData(['alarms'])).toBeUndefined();
});
