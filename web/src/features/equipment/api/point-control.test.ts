// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import {
  ConflictError,
  ForbiddenError,
  ServerError,
  UnauthorizedError,
  SessionExpiredError,
  toApiError,
} from '@/shared/api';
import type { Point } from '../model/equipment';
import { emptyAlarm } from '../model/point-draft';
import {
  controlFailure,
  controlPoint,
  switchArming,
  switchValue,
} from './point-control';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const point = (decode: Point['decode']): Point => ({
  id: 'p',
  addressId: '',
  equipmentId: 'e',
  pointName: '開關',
  writable: true,
  decode,
  offText: '關',
  onText: '開',
  unit: '',
  alarm: emptyAlarm,
});

test('送出控制值到點位的控制入口', async () => {
  let received: unknown;
  server.use(
    http.post(
      new URL('/api/points/p/commands', window.location.href).href,
      async ({ request }) => {
        received = await request.json();
        return HttpResponse.json({ outcome: 'written' });
      },
    ),
  );
  await controlPoint('p', 1);
  expect(received).toEqual({ value: 1 });
});

test('警報開關以 arming 種類送 1 或 0', async () => {
  const received: unknown[] = [];
  server.use(
    http.post(
      new URL('/api/points/p/commands', window.location.href).href,
      async ({ request }) => {
        received.push(await request.json());
        return HttpResponse.json({ outcome: 'written' });
      },
    ),
  );
  await switchArming('p', true);
  await switchArming('p', false);
  expect(received).toEqual([
    { kind: 'arming', value: 1 },
    { kind: 'arming', value: 0 },
  ]);
});

test('沒有權限、被取代與設備未回應都有說明', async () => {
  const url = new URL('/api/points/p/commands', window.location.href).href;
  for (const [status, error] of [
    [403, ForbiddenError],
    [409, ConflictError],
    [502, ServerError],
  ] as const) {
    server.use(http.post(url, () => new HttpResponse(null, { status })));
    const failure = await controlPoint('p', 0).catch(
      (caught: unknown) => caught,
    );
    expect(failure).toBeInstanceOf(error);
    expect(controlFailure(failure)).toMatch(/權限|取代|沒有回應/);
  }
  expect(controlFailure(new UnauthorizedError())).toContain('失敗');
  expect(controlFailure(new SessionExpiredError())).toBe(
    '登入已到期，請重新登入後再操作',
  );
  expect(
    controlFailure(
      toApiError(400, { errors: { '': ['試用已結束，控制已停止'] } }),
    ),
  ).toBe('試用已結束，控制已停止');
});

test('數位開關送 1 或 0，代碼開關送開或關的代碼', () => {
  const bit = point({ kind: 'bit' });
  expect(switchValue(bit, true)).toBe(1);
  expect(switchValue(bit, false)).toBe(0);
  const codes = point({
    kind: 'codeMap',
    codes: [
      { code: '0', text: '關' },
      { code: '255', text: '開', on: true },
    ],
  });
  expect(switchValue(codes, true)).toBe(255);
  expect(switchValue(codes, false)).toBe(0);
});
