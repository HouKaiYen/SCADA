// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactElement } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { Equipment, Point } from '@/features/equipment';
import { createQueryClient } from '@/shared/api';
import { ReliabilityEditor } from './ReliabilityEditor';
import { ReliabilityReport } from './ReliabilityReport';

const data = vi.hoisted(() => ({
  equipment: [] as unknown[],
  points: [] as unknown[],
}));
vi.mock('@/features/equipment', () => ({
  loadEquipmentData: () => data,
  siteInfo: () => ({ subsystemName: () => '空調', pageName: () => '一樓' }),
}));
vi.mock('@/shared/charts', () => ({
  chartTheme: { neutral: '#999' },
  seriesColor: () => '#000',
  MiniPie: ({ label }: { label: string }) => <span>{label}</span>,
}));

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

const at = (path: string) => new URL(path, window.location.href).href;

const equipment = (id: string, name: string) =>
  ({ id, name, subsystemId: 'hvac', pageId: '' }) as Equipment;
const point = (equipmentId: string, id: string, pointName: string) =>
  ({
    id,
    equipmentId,
    pointName,
    writable: false,
    onText: '是',
    decode: { kind: 'bit' },
  }) as unknown as Point;

beforeEach(() => {
  data.equipment = [equipment('a', '主機一'), equipment('b', '主機二')];
  data.points = ['a', 'b'].flatMap((id) => [
    point(id, `${id}-run`, '運轉'),
    point(id, `${id}-trip`, '過載'),
  ]);
});

const bound = (id: string) => ({
  equipmentId: id,
  operatingPointId: `${id}-run`,
  operatingValue: 1,
  faultPointId: `${id}-trip`,
  faultValue: 1,
  needsReselection: false,
});

function serve(bindings: object[], results: object[] = []) {
  server.use(
    http.get(at('/api/reliability/equipment'), () =>
      HttpResponse.json(bindings),
    ),
    http.get(at('/api/reliability/reports'), () => HttpResponse.json(results)),
  );
}

const open = (page: ReactElement) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      {page}
    </QueryClientProvider>,
  );

describe('可靠度分析', () => {
  it('依可靠度低到高列出伺服器累計的時數；沒有累計時間時註明', async () => {
    serve(
      [bound('a'), bound('b')],
      [
        {
          equipmentId: 'a',
          operatingSeconds: 0,
          overloadSeconds: 0,
          offlineSeconds: 0,
          needsReselection: false,
        },
        {
          equipmentId: 'b',
          operatingSeconds: 324_000,
          overloadSeconds: 36_000,
          offlineSeconds: 18_000,
          needsReselection: false,
        },
      ],
    );
    open(<ReliabilityReport />);
    expect(screen.getByText('正在讀取可靠度資料…')).toBeTruthy();
    const rows = await screen.findAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('可靠度'),
      expect.stringMatching(
        /主機二.*90 小時 0 分.*10 小時 0 分.*5 小時 0 分.*90\.0%/,
      ),
      expect.stringMatching(/主機一.*100\.0%尚無累計時間/),
    ]);
    expect(screen.getByText('主機二 時間分布')).toBeTruthy();
    expect(screen.queryByText('主機一 時間分布')).toBeNull();
  });

  it('點位需重新選擇的設備不顯示結果並提示', async () => {
    serve(
      [{ equipmentId: 'a', needsReselection: true }],
      [{ equipmentId: 'a', needsReselection: true }],
    );
    open(<ReliabilityReport />);
    expect(await screen.findByText(/有 1 台設備的點位已變更/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('尚未選擇設備時說明到哪裡設定', async () => {
    serve([]);
    open(<ReliabilityReport />);
    expect(await screen.findByText(/尚未選擇要分析的設備/)).toBeTruthy();
  });

  it('已儲存的設備點位被移除時，工程頁直接標示要重新選擇的欄位', async () => {
    serve([
      {
        ...bound('a'),
        faultPointId: null,
        faultValue: null,
        needsReselection: true,
      },
    ]);
    open(<ReliabilityEditor />);
    expect(await screen.findByText('請選擇過載點位')).toBeTruthy();
    expect(screen.queryByText('請選擇運轉點位')).toBeNull();
  });

  it('剛勾選的設備在儲存前不標示錯誤', async () => {
    serve([]);
    open(<ReliabilityEditor />);
    fireEvent.click(await screen.findByRole('checkbox', { name: '主機一' }));
    expect(
      screen.getByRole('combobox', { name: '主機一 運轉點位' }),
    ).toBeTruthy();
    expect(screen.queryByText('請選擇運轉點位')).toBeNull();
  });

  it('只有可控制的點位時說明需要唯讀的狀態點位', async () => {
    data.points = data.points.map((item) => ({
      ...(item as Point),
      writable: true,
    }));
    serve([]);
    open(<ReliabilityEditor />);
    expect(await screen.findAllByText(/唯讀的狀態點位不足兩個/)).toHaveLength(
      2,
    );
  });

  it('讀取失敗可重新載入', async () => {
    server.use(
      http.get(
        at('/api/reliability/equipment'),
        () => new HttpResponse(null, { status: 500 }),
      ),
      http.get(at('/api/reliability/reports'), () => HttpResponse.json([])),
    );
    open(<ReliabilityReport />);
    expect(await screen.findByRole('button', { name: /重新/ })).toBeTruthy();
  });

  it('儲存只送出新增與移除的設備', async () => {
    const requests: string[] = [];
    serve([bound('a')]);
    const track = ({ request }: { request: Request }) => {
      requests.push(`${request.method} ${new URL(request.url).pathname}`);
      return new HttpResponse(null, { status: 204 });
    };
    server.use(
      http.put(at('/api/reliability/equipment/:id/binding'), track),
      http.delete(at('/api/reliability/equipment/:id/binding'), track),
    );
    open(<ReliabilityEditor />);
    fireEvent.click(await screen.findByRole('checkbox', { name: '主機一' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '主機二' }));
    fireEvent.change(
      screen.getByRole('combobox', { name: '主機二 運轉點位' }),
      {
        target: { value: JSON.stringify(['b-run', '1']) },
      },
    );
    fireEvent.change(
      screen.getByRole('combobox', { name: '主機二 過載點位' }),
      {
        target: { value: JSON.stringify(['b-trip', '1']) },
      },
    );
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await screen.findByText(/已儲存/);
    expect(requests).toEqual([
      'PUT /api/reliability/equipment/b/binding',
      'DELETE /api/reliability/equipment/a/binding',
    ]);
  });

  it('儲存途中又勾選設備時保留該修改，不顯示已儲存', async () => {
    serve([]);
    let finish: () => void = () => undefined;
    server.use(
      http.put(at('/api/reliability/equipment/:id/binding'), async () => {
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );
    open(<ReliabilityEditor />);
    fireEvent.click(await screen.findByRole('checkbox', { name: '主機一' }));
    for (const [name, id] of [
      ['主機一 運轉點位', 'a-run'],
      ['主機一 過載點位', 'a-trip'],
    ])
      fireEvent.change(screen.getByRole('combobox', { name }), {
        target: { value: JSON.stringify([id, '1']) },
      });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '主機二' }));
    let reads = 0;
    server.use(
      http.get(at('/api/reliability/equipment'), () => {
        reads += 1;
        return HttpResponse.json([bound('a')]);
      }),
    );
    await waitFor(() => {
      finish();
      expect(reads).toBe(1);
    });
    // 等儲存後的重新讀取套用到畫面
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(
      screen.getByRole<HTMLInputElement>('checkbox', { name: /主機二/ })
        .checked,
    ).toBe(true);
    expect(screen.queryByText(/^已儲存，/)).toBeNull();
  });

  it('伺服器拒絕時保留修改並顯示原因', async () => {
    serve([bound('a')]);
    server.use(
      http.delete(
        at('/api/reliability/equipment/a/binding'),
        () => new HttpResponse(null, { status: 403 }),
      ),
    );
    open(<ReliabilityEditor />);
    const box = await screen.findByRole<HTMLInputElement>('checkbox', {
      name: '主機一',
    });
    fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('儲存失敗'),
    );
    expect(box.checked).toBe(false);
  });
});
