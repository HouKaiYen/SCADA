import { QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { forgetIdentityData } from './identity-data';
import { grantsQuery, sessionQuery } from './session-queries';

it('換身分時清除前一位的資料與控制權限，只保留目前的身分', () => {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { visitor: true } as never);
  client.setQueryData(grantsQuery.queryKey, {
    fullAccess: true,
    subsystems: [],
    devices: [],
  });
  client.setQueryData(['alarms'], ['前一位看到的警報']);

  forgetIdentityData(client);

  expect(client.getQueryData(sessionQuery.queryKey)).toEqual({ visitor: true });
  expect(client.getQueryData(grantsQuery.queryKey)).toBeUndefined();
  expect(client.getQueryData(['alarms'])).toBeUndefined();
});
