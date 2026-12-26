// @vitest-environment jsdom
import { QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createQueryClient } from '@/shared/api';
import { AutomationRules } from './AutomationRules';

const url = (path: string) => new URL(path, window.location.href).href;

const definition = {
  name: '火警停空調',
  nodes: [
    {
      id: 't',
      config: {
        kind: 'time',
        days: [1],
        from: '18:00',
        to: '08:00',
      },
      x: 0,
      y: 0,
    },
    {
      id: 'n',
      config: { kind: 'notify', level: null, text: '下班時段' },
      x: 200,
      y: 0,
    },
  ],
  edges: [{ from: 't', to: 'n' }],
};
const rule = (next: object = {}) => ({
  id: 'r1',
  revision: 2,
  name: '火警停空調',
  enabled: true,
  draft: definition,
  published: definition,
  hasUnpublishedChanges: false,
  pausedReason: null,
  lastTriggeredAt: null,
  state: { results: { t: true, n: true }, remaining: {}, reason: null },
  ...next,
});

let stored: unknown[] = [];
let engineer = true;
let grants: object = {};
let paused = false;
let requests: string[] = [];
let buttons: object[] = [];
const server = setupServer(
  http.get(url('/api/control/interlocks'), () => HttpResponse.json(stored)),
  http.get(url('/api/control/interlock-switch'), () =>
    HttpResponse.json({ paused, updatedBy: null, updatedAt: null }),
  ),
  http.get(url('/api/virtual-buttons'), () => HttpResponse.json(buttons)),
  http.get(url('/api/control-groups'), () => HttpResponse.json([])),
  http.get(url('/api/sessions/current'), () =>
    HttpResponse.json({ username: 'u', import: engineer }),
  ),
  http.get(url('/api/capabilities'), () => HttpResponse.json(grants)),
  http.get(url('/api/screens/:screen/snapshot'), () =>
    HttpResponse.json({ equipment: [], samples: [] }),
  ),
  http.patch(url('/api/control/interlocks/r1'), ({ request }) => {
    requests.push(new URL(request.url).search);
    return HttpResponse.json(rule({ revision: 3 }));
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  vi.restoreAllMocks();
  stored = [];
  engineer = true;
  grants = {};
  paused = false;
  requests = [];
  buttons = [];
});

const open = (editing = true) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AutomationRules editing={editing} />
    </QueryClientProvider>,
  );
const row = async (name: string) =>
  (await screen.findByRole('button', { name })).closest('tr')!;

describe('連動頁', () => {
  it('清單顯示伺服器的即時狀態、暫停原因、不可用原因與未發布修改', async () => {
    engineer = false;
    stored = [
      rule({ hasUnpublishedChanges: true }),
      rule({
        id: 'r2',
        name: '互相觸發',
        published: { ...definition, name: '互相觸發' },
        draft: null,
        enabled: false,
        pausedReason: '1 分鐘內執行超過 10 次，已自動暫停',
        state: null,
      }),
      rule({
        id: 'r3',
        name: '回風排風',
        published: { ...definition, name: '回風排風' },
        draft: null,
        state: {
          results: { t: null, n: null },
          remaining: {},
          reason: '輸入資料不可用：回風溫度',
        },
      }),
    ];
    open(false);
    const first = within(await row('火警停空調'));
    expect(first.getByText('成立')).toBeTruthy();
    expect(first.getByText('已發布・有未發布的草稿')).toBeTruthy();
    const second = within(await row('互相觸發'));
    expect(second.getByText('已自動暫停')).toBeTruthy();
    expect(second.getByText('1 分鐘內執行超過 10 次，已自動暫停')).toBeTruthy();
    const third = within(await row('回風排風'));
    expect(third.getByText('資料不可用')).toBeTruthy();
    expect(third.getByText('輸入資料不可用：回風溫度')).toBeTruthy();
  });

  it('只能查看的帳號開關與總開關反灰，不提供編輯', async () => {
    engineer = false;
    stored = [rule()];
    open(false);
    await row('火警停空調');
    const switches = screen.getAllByRole('switch');
    expect(switches).toHaveLength(2);
    for (const item of switches) expect(item.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: '＋ 新增連動' })).toBeNull();
    expect(screen.queryByRole('button', { name: '發布' })).toBeNull();
  });

  it('有開關連動權的帳號可停用規則與切換總開關', async () => {
    engineer = false;
    grants = { switches: ['automationSwitch'] };
    stored = [rule()];
    open(false);
    const toggle = await screen.findByRole('switch', {
      name: '啟用「火警停空調」',
    });
    expect(screen.getByRole('switch', { name: /連動總開關/ })).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() => expect(requests).toEqual(['?revision=2']));
    expect(await screen.findByText(/已停用「火警停空調」/)).toBeTruthy();
  });

  it('發布被拒絕時列出節點問題', async () => {
    stored = [rule({ hasUnpublishedChanges: true, published: null })];
    server.use(
      http.post(url('/api/control/interlocks/r1/revisions'), () =>
        HttpResponse.json(
          { details: [{ nodeId: 'n', text: '紀錄節點的對象已失效' }] },
          { status: 400 },
        ),
      ),
    );
    open();
    const publish = await screen.findByRole('button', { name: '發布' });
    await waitFor(() => expect(publish).toHaveProperty('disabled', false));
    fireEvent.click(publish);
    expect(await screen.findByText('紀錄節點的對象已失效')).toBeTruthy();
  });

  it('他人改過的規則：刪除回 409 時提示並重新讀取', async () => {
    stored = [rule()];
    server.use(
      http.delete(url('/api/control/interlocks/r1'), () => {
        stored = [rule({ revision: 5, name: '別人改的名稱' })];
        return HttpResponse.json({}, { status: 409 });
      }),
    );
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    open();
    fireEvent.click(await screen.findByRole('button', { name: '刪除' }));
    expect(await screen.findByText(/其他人已修改或刪除/)).toBeTruthy();
    expect(await row('別人改的名稱')).toBeTruthy();
  });

  it('新增的規則儲存草稿後以修訂號 0 建立', async () => {
    let body: { revision?: number; definition?: { name: string } } = {};
    server.use(
      http.put(
        url('/api/control/interlocks/:id/draft'),
        async ({ request, params }) => {
          body = (await request.json()) as typeof body;
          stored = [
            rule({
              id: params.id,
              revision: 1,
              name: '新連動 1',
              enabled: false,
              published: null,
              draft: { name: '新連動 1', nodes: [], edges: [] },
              state: null,
            }),
          ];
          return HttpResponse.json(stored[0] as object);
        },
      ),
    );
    open();
    fireEvent.click(await screen.findByRole('button', { name: '＋ 新增連動' }));
    fireEvent.click(screen.getByRole('button', { name: '儲存草稿' }));
    expect(await screen.findByText('已儲存草稿。')).toBeTruthy();
    expect(body).toMatchObject({
      revision: 0,
      definition: { name: '新連動 1' },
    });
  });

  it('總開關暫停前先確認，取消就不送出', async () => {
    grants = { switches: ['automationSwitch'] };
    stored = [rule()];
    const sent: unknown[] = [];
    server.use(
      http.patch(url('/api/control/interlock-switch'), async ({ request }) => {
        sent.push(await request.json());
        paused = true;
        return HttpResponse.json({ paused });
      }),
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    open();
    const master = await screen.findByRole('switch', { name: /連動總開關/ });
    fireEvent.click(master);
    expect(confirm).toHaveBeenCalled();
    expect(sent).toEqual([]);
    confirm.mockReturnValue(true);
    fireEvent.click(master);
    expect(await screen.findByText(/已暫停所有連動/)).toBeTruthy();
    expect(sent).toEqual([{ paused: true }]);
    // 規則清單的狀態也會顯示「全部暫停」，這裡只看總開關
    await vi.waitFor(() => expect(master.textContent).toBe('全部暫停'));
    expect(master.getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/暫停期間所有規則都不執行/)).toBeTruthy();
  });

  it('讀取失敗時顯示重試', async () => {
    server.use(
      http.get(url('/api/control/interlocks'), () =>
        HttpResponse.json({}, { status: 500 }),
      ),
    );
    open();
    expect(
      await screen.findByRole('button', { name: '重新讀取' }),
    ).toBeTruthy();
  });
});

describe('虛擬按鍵管理', () => {
  const button = {
    id: 'b1',
    revision: 1,
    name: '全棟全開',
    kind: 'button',
    subsystemId: 'lighting',
    placement: { scope: 'subsystem', pageId: null },
    state: 0,
    canPress: true,
  };

  it('一鍵建立連動：存成只有條件的草稿並選取，不預設動作', async () => {
    buttons = [button];
    stored = [rule()];
    let saved: { revision: number; definition: typeof definition } | undefined;
    server.use(
      http.put(
        url('/api/control/interlocks/:id/draft'),
        async ({ request, params }) => {
          saved = (await request.json()) as typeof saved;
          const created = rule({
            id: params.id,
            revision: 1,
            name: saved!.definition.name,
            enabled: false,
            draft: saved!.definition,
            published: null,
            hasUnpublishedChanges: true,
            state: null,
          });
          stored = [...stored, created];
          return HttpResponse.json(created);
        },
      ),
    );
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    open();
    fireEvent.click(
      await screen.findByRole('button', { name: /建立按下時的連動/ }),
    );
    const created = await row('按下「全棟全開」時');
    await waitFor(() => expect(created.dataset.selected).toBe('true'));
    expect(scrolled.mock.contexts[0]).toBe(
      (await screen.findByRole('region', { name: /按下「全棟全開」時/ }))
        .parentElement,
    );
    expect(saved!.revision).toBe(0);
    expect(
      saved!.definition.nodes.map(({ config }) => config as object),
    ).toEqual([
      expect.objectContaining({ kind: 'point', pointId: 'vbtn:b1' }),
      expect.objectContaining({ kind: 'compare', op: 'eq', value: 1 }),
    ]);
  });

  it('使用中的按鍵刪除被拒時，列出使用它的連動與排程', async () => {
    buttons = [button];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    server.use(
      http.delete(url('/api/virtual-buttons/b1'), () =>
        HttpResponse.json(
          {
            code: 'inUse',
            detail: '按鍵正在被連動或排程使用，請先移除引用。',
            users: [{ kind: 'interlock', id: 'r1', name: '火警停空調' }],
          },
          { status: 409 },
        ),
      ),
    );
    open();
    const line = (await screen.findByText('全棟全開')).closest('tr')!;
    fireEvent.click(within(line).getByRole('button', { name: '刪除' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      '連動「火警停空調」',
    );
  });

  it('同一子系統同名時擋下；換名稱後儲存到伺服器', async () => {
    buttons = [button, { ...button, id: 'b2', name: '會議' }];
    let body: object | undefined;
    server.use(
      http.put(url('/api/virtual-buttons/b1'), async ({ request }) => {
        body = (await request.json()) as object;
        buttons = [{ ...button, revision: 2, name: '全開' }];
        return HttpResponse.json(buttons[0]);
      }),
    );
    open();
    const line = (await screen.findByText('全棟全開')).closest('tr')!;
    fireEvent.click(within(line).getByRole('button', { name: '編輯' }));
    fireEvent.change(screen.getByLabelText(/^名稱/), {
      target: { value: '會議' },
    });
    expect(screen.getByRole('alert').textContent).toBe(
      '同一子系統已有同名按鍵',
    );
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: '儲存' }).disabled,
    ).toBe(true);
    fireEvent.change(screen.getByLabelText(/^名稱/), {
      target: { value: '全開' },
    });
    fireEvent.click(screen.getByRole('button', { name: '儲存' }));
    expect(await screen.findByText('全開')).toBeTruthy();
    expect(body).toMatchObject({ revision: 1, name: '全開' });
  });
});

describe('虛擬按鍵表單', () => {
  it('新增時預設為單頁按鈕，空白名稱不能儲存，取消後關閉', async () => {
    open();
    fireEvent.click(
      await screen.findByRole('button', { name: '＋ 新增虛擬按鍵' }),
    );
    expect((screen.getByLabelText('類型') as HTMLSelectElement).value).toBe(
      'button',
    );
    expect(screen.getByRole('button', { name: '儲存' })).toHaveProperty(
      'disabled',
      true,
    );
    fireEvent.change(screen.getByLabelText('顯示位置'), {
      target: { value: '*' },
    });
    expect((screen.getByLabelText('顯示位置') as HTMLSelectElement).value).toBe(
      '*',
    );
    fireEvent.click(screen.getByRole('button', { name: '取消' }));
    expect(screen.queryByLabelText('顯示位置')).toBeNull();
    expect(screen.getByText('尚無虛擬按鍵。')).toBeTruthy();
  });
});
