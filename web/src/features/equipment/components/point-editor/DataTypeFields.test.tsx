// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { useState } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Address } from '@/features/communication';
import {
  defaultNumber,
  type NumberDecoding,
} from '@/features/equipment/model/point-draft';
import { createQueryClient } from '@/shared/api';
import { DataTypeFields } from './DataTypeFields';

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const address: Address = {
  id: 'a1',
  moduleId: 'm1',
  area: 'holdingRegister',
  offset: 6,
  note: '',
};

type Row = { value?: number; fault?: { kind: string; code?: number } };
const readAt = '2026-12-25T01:02:03Z';
const time = new Date(readAt).toLocaleTimeString('zh-TW', { hour12: false });
const queries: string[] = [];

/** 依序回應每次讀取；最後一組重複使用。 */
function respond(...responses: Row[][]) {
  queries.length = 0;
  server.use(
    http.get('*/api/acquisition/modules/m1/readings', ({ request }) => {
      queries.push(new URL(request.url).search);
      const rows =
        responses[Math.min(queries.length, responses.length) - 1] ?? [];
      return HttpResponse.json(
        rows.map((row, index) => ({
          offset: 6 + index,
          ...(row.fault?.kind !== 'notCreated' && { readAt }),
          ...row,
        })),
      );
    }),
  );
}

const notCreated = { fault: { kind: 'notCreated' } };
const offline = { fault: { kind: 'offline' } };

function Editor() {
  const [decode, setDecode] = useState<NumberDecoding>(defaultNumber);
  return (
    <DataTypeFields
      decode={decode}
      address={address}
      rangeText="40007"
      refs={['40007']}
      onChange={(values) => setDecode({ ...decode, ...values })}
    />
  );
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Editor />
    </QueryClientProvider>,
  );

const field = (ref: string) =>
  screen.getByRole<HTMLInputElement>('textbox', { name: ref });
const result = (format: string) =>
  screen.getByRole('radio', { name: new RegExp(`^${format}`) }).closest('label')
    ?.textContent;

describe('資料型別比對帶入即時讀值', () => {
  it('開啟時帶入 4 個暫存器的現場值並標示讀取時間', async () => {
    respond([{ value: 0x4369 }, { value: 0x8000 }, { value: 0 }, { value: 0 }]);
    show();
    await waitFor(() => expect(field('40007').value).toBe('0x4369'));
    expect(field('40008').value).toBe('0x8000');
    expect(screen.getByRole('status').textContent).toBe(
      `即時讀值（讀取時間 ${time}）`,
    );
    expect(result('float32')).toContain('233.5');
    expect(queries).toEqual(['?area=holdingRegister&offset=6&count=4']);
  });

  it('部分位址沒有讀值時保留手動輸入並標示原因', async () => {
    respond([{ value: 0x4369 }, { value: 0x8000 }, notCreated, notCreated]);
    show();
    await waitFor(() => expect(field('40007').value).toBe('0x4369'));
    expect(screen.getByText('40009 未建立')).toBeTruthy();
    expect(screen.getByText('40010 未建立')).toBeTruthy();
    fireEvent.change(field('40010'), { target: { value: '0x0001' } });
    expect(field('40010').value).toBe('0x0001');
    // 0x4369800000000001 依手動輸入值換算
    expect(result('uint64')).toContain('4.857');
  });

  it('手動修改的欄位重新讀取後維持，按帶入即時讀值才恢復', async () => {
    const zero = { value: 0 };
    respond(
      [{ value: 0x4369 }, { value: 0x8000 }, zero, zero],
      [{ value: 0x1111 }, { value: 0x2222 }, zero, zero],
    );
    show();
    await waitFor(() => expect(field('40007').value).toBe('0x4369'));
    fireEvent.change(field('40007'), { target: { value: '0x4148' } });
    fireEvent.click(screen.getByRole('button', { name: '重新讀取' }));
    await waitFor(() => expect(field('40008').value).toBe('0x2222'));
    expect(field('40007').value).toBe('0x4148');
    fireEvent.click(screen.getByRole('button', { name: '帶入即時讀值' }));
    expect(field('40007').value).toBe('0x1111');
  });

  it('模組離線時顯示無即時讀值，欄位為範例值可手動輸入', async () => {
    respond([offline, offline, offline, offline]);
    show();
    await screen.findByText('無即時讀值（模組離線）');
    expect(field('40007').value).toBe('0x4148');
    expect(screen.queryByRole('button', { name: '帶入即時讀值' })).toBeNull();
    fireEvent.change(field('40007'), { target: { value: '12' } });
    expect(field('40007').value).toBe('12');
  });
});
