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
import type { EditMode } from './ScheduleEditor';
import { Schedules } from './Schedules';

const url = (path: string) => new URL(path, window.location.href).href;

const definition = (time: string) => ({
  name: '公共區照明',
  mode: 'weekly',
  days: [1, 2, 3, 4, 5],
  targets: [{ pointId: 'light', kind: 'control' }],
  entries: [
    { time, nextDay: false, actions: [{ target: 0, op: 'set', value: 1 }] },
  ],
  holidays: [],
});
const item = (revision: number, time = '18:00') => ({
  id: 's1',
  revision,
  enabled: true,
  draft: definition(time),
  published: definition(time),
  hasUnpublishedChanges: false,
  targets: [
    {
      kind: 'control',
      pointId: 'light',
      name: '公共照明－迴路 1',
      subsystemId: 'lighting',
      pageId: 'p1',
      valid: true,
    },
  ],
  next: {
    at: '2026-12-28T10:00:00Z',
    actions: [{ kind: 'control', pointId: 'light', value: 1 }],
  },
});

let stored: unknown[] = [];
let grants: object = { fullAccess: true };
const server = setupServer(
  http.get(url('/api/control/schedules'), () => HttpResponse.json(stored)),
  http.get(url('/api/sessions/current'), () =>
    // 操作員身分：點位與狀態文字由畫面快照取得
    HttpResponse.json({ username: 'op', import: false }),
  ),
  http.get(url('/api/capabilities'), () => HttpResponse.json(grants)),
  http.get(url('/api/screens/:screen/snapshot'), () =>
    HttpResponse.json({
      equipment: [
        {
          id: 'e1',
          name: '公共照明',
          subsystemId: 'lighting',
          pageId: 'p1',
          points: [
            { id: 'light', name: '迴路 1', writable: true, onText: '開' },
            {
              id: 'pir',
              name: '紅外線 A',
              alarm: { enabled: true, armingSwitch: true },
            },
          ],
        },
      ],
      samples: [],
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  stored = [];
  grants = { fullAccess: true };
});

const open = (mode: EditMode = 'full') =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Schedules mode={mode} />
    </QueryClientProvider>,
  );
const button = (name: string) =>
  screen.getByRole('button', { name }) as HTMLButtonElement;
const time = () => screen.getByLabelText('第 1 列時間') as HTMLInputElement;

describe('排程頁', () => {
  it('沒有排程時顯示空狀態，不讀瀏覽器保存的舊排程', async () => {
    localStorage.setItem(
      'scada-preview-schedules',
      JSON.stringify([{ id: 'old', name: '舊的示範排程' }]),
    );
    open();
    expect(await screen.findByText(/目前沒有排程/)).toBeTruthy();
    expect(screen.queryByText('舊的示範排程')).toBeNull();
  });

  it('清單顯示伺服器的下次執行與動作', async () => {
    stored = [item(2)];
    open();
    const row = within(
      (await screen.findByRole('button', { name: '公共區照明' })).closest(
        'tr',
      )!,
    );
    expect(row.getByText(/12\/28/)).toBeTruthy();
    expect(await row.findByText('公共照明－迴路 1：開')).toBeTruthy();
    expect(row.getByText('已發布')).toBeTruthy();
  });

  it('他人已修改時告知並換成伺服器的內容', async () => {
    stored = [item(2)];
    let sent: unknown;
    server.use(
      http.put(url('/api/control/schedules/s1/draft'), async ({ request }) => {
        sent = await request.json();
        stored = [item(3, '19:00')];
        return new HttpResponse(null, { status: 409 });
      }),
    );
    open();
    await screen.findByRole('button', { name: '儲存草稿' });
    fireEvent.change(time(), { target: { value: '17:30' } });
    fireEvent.click(button('儲存草稿'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '其他人已修改或刪除這筆排程，已重新讀取最新內容。',
    );
    await waitFor(() => expect(time().value).toBe('19:00'));
    expect(sent).toMatchObject({ revision: 2 });
  });

  it('伺服器拒絕時原因顯示在表單旁，保留已輸入的內容', async () => {
    stored = [item(2)];
    server.use(
      http.put(url('/api/control/schedules/s1/draft'), () =>
        HttpResponse.json({ error: '時間列重複：17:30' }, { status: 400 }),
      ),
    );
    open();
    await screen.findByRole('button', { name: '儲存草稿' });
    fireEvent.change(time(), { target: { value: '17:30' } });
    fireEvent.click(button('儲存草稿'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      '時間列重複：17:30',
    );
    expect(time().value).toBe('17:30');
  });

  it('發布先以讀到的修訂號儲存草稿，再以新修訂號發布', async () => {
    stored = [item(2)];
    const seen: string[] = [];
    server.use(
      http.put(url('/api/control/schedules/s1/draft'), async ({ request }) => {
        const body = (await request.json()) as { revision: number };
        seen.push(`draft ${body.revision}`);
        return HttpResponse.json({ revision: 3 });
      }),
      http.post(url('/api/control/schedules/s1/revisions'), ({ request }) => {
        seen.push(
          `publish ${new URL(request.url).searchParams.get('revision')}`,
        );
        stored = [item(4, '17:30')];
        return HttpResponse.json({ revision: 4 }, { status: 201 });
      }),
    );
    open();
    await screen.findByRole('button', { name: '發布' });
    fireEvent.change(time(), { target: { value: '17:30' } });
    fireEvent.click(button('發布'));
    expect(await screen.findByText('已發布。')).toBeTruthy();
    expect(seen).toEqual(['draft 2', 'publish 3']);
    expect(button('儲存草稿').disabled).toBe(true);
  });

  it('只有查看權時不能修改、發布或啟停', async () => {
    stored = [item(2)];
    grants = {
      fullAccess: false,
      subsystems: [{ id: 'lighting', actions: ['view'] }],
      devices: [],
    };
    open('time');
    expect(await screen.findByText('只有查看權限，不能修改。')).toBeTruthy();
    expect(time().readOnly).toBe(true);
    expect(button('儲存草稿').disabled).toBe(true);
    expect(button('發布').disabled).toBe(true);
    expect((screen.getByRole('switch') as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.queryByRole('button', { name: '刪除' })).toBeNull();
  });

  it('建立週一至週五 08:00 警報關閉、18:00 警報開啟，儲存為修訂號 0 並保持選取', async () => {
    stored = [item(2)];
    let sent: { revision: number; definition: unknown } | undefined;
    server.use(
      http.put(
        url('/api/control/schedules/:id/draft'),
        async ({ request, params }) => {
          sent = (await request.json()) as typeof sent;
          // 清單依名稱排序，新排程排在原有排程後面
          stored = [
            item(2),
            {
              ...item(1),
              id: params.id,
              enabled: false,
              draft: sent!.definition,
              published: null,
              hasUnpublishedChanges: true,
              next: null,
            },
          ];
          return HttpResponse.json({ revision: 1 });
        },
      ),
    );
    open();
    await screen.findAllByText('公共照明－迴路 1：開');
    fireEvent.click(button('＋ 新增排程'));
    const choose = (value: string) => {
      fireEvent.change(screen.getByLabelText('加入控制對象'), {
        target: { value },
      });
      fireEvent.click(button('＋控制對象'));
    };
    choose(JSON.stringify(['pir', true]));
    const action = (at: string, value: string) =>
      fireEvent.change(
        screen.getByLabelText(`${at} 公共照明－紅外線 A 警報開關`),
        { target: { value } },
      );
    action('08:00', '0');
    fireEvent.click(button('＋時間列'));
    fireEvent.change(screen.getByLabelText('第 2 列時間'), {
      target: { value: '18:00' },
    });
    action('18:00', '1');
    fireEvent.click(button('儲存草稿'));
    expect(await screen.findByText('已儲存草稿。')).toBeTruthy();
    expect(sent).toEqual({
      revision: 0,
      definition: {
        name: '新排程 2',
        mode: 'weekly',
        days: [1, 2, 3, 4, 5],
        targets: [{ pointId: 'pir', kind: 'arming' }],
        entries: [
          {
            time: '08:00',
            nextDay: false,
            actions: [{ target: 0, op: 'disarm' }],
          },
          {
            time: '18:00',
            nextDay: false,
            actions: [{ target: 0, op: 'arm' }],
          },
        ],
        holidays: [],
      },
    });
    expect(screen.getAllByRole('button', { name: '新排程 2' })).toHaveLength(1);
    expect((screen.getByLabelText('排程名稱') as HTMLInputElement).value).toBe(
      '新排程 2',
    );
  });

  const editor = async () => {
    stored = [item(2)];
    open();
    await screen.findByRole('button', { name: '儲存草稿' });
    await screen.findAllByText('公共照明－迴路 1：開');
  };

  it('切換單次、勾選星期與隔天會反映在表單上', async () => {
    await editor();
    const monday = screen.getByRole('checkbox', { name: '一' });
    fireEvent.click(monday);
    expect((monday as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole('checkbox', { name: '隔天' }));
    expect(
      (screen.getByRole('checkbox', { name: '隔天' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    fireEvent.click(button('單次'));
    expect(button('單次').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('日期') as HTMLInputElement).value).toMatch(
      /^\d{4}-\d{2}-\d{2}$/,
    );
    expect(screen.getByText('未儲存')).toBeTruthy();
  });

  it('假日例外可新增與移除，重複日期不能再加', async () => {
    await editor();
    const input = screen.getByLabelText('新增假日例外日期');
    fireEvent.change(input, { target: { value: '2027-01-01' } });
    fireEvent.click(button('＋假日'));
    expect(screen.getByText('2027-01-01')).toBeTruthy();
    fireEvent.change(input, { target: { value: '2027-01-01' } });
    expect(button('＋假日').disabled).toBe(true);
    fireEvent.click(button('移除假日 2027-01-01'));
    expect(screen.queryByText('2027-01-01')).toBeNull();
  });

  it('移除時間列與控制對象後列出發布前的問題', async () => {
    await editor();
    expect(screen.getByText(/未來 7 天預覽/).textContent).toMatch(/[1-9] 次/);
    fireEvent.click(button('移除 18:00 這一列'));
    expect(screen.queryByLabelText('第 1 列時間')).toBeNull();
    expect(screen.getByText('未來 7 天沒有執行時間。')).toBeTruthy();
    fireEvent.click(button('移除控制對象 公共照明－迴路 1'));
    expect(screen.getByText(/發布前需處理 \d+ 個問題/)).toBeTruthy();
    expect(button('發布').disabled).toBe(true);
    const options = within(screen.getByLabelText('加入控制對象'))
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(options).toContain('公共照明－迴路 1');
  });

  it('刪除前先確認，取消就不送出', async () => {
    let deleted = 0;
    server.use(
      http.delete(url('/api/control/schedules/s1'), () => {
        deleted += 1;
        stored = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await editor();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(button('刪除'));
    expect(confirm).toHaveBeenCalledWith('刪除排程「公共區照明」？');
    expect(deleted).toBe(0);
    confirm.mockReturnValue(true);
    fireEvent.click(button('刪除'));
    await waitFor(() => expect(deleted).toBe(1));
    confirm.mockRestore();
  });

  it('清單的開關停用排程並顯示結果', async () => {
    stored = [item(2)];
    let sent: unknown;
    server.use(
      http.patch(url('/api/control/schedules/s1'), async ({ request }) => {
        sent = await request.json();
        stored = [{ ...item(3), enabled: false, next: null }];
        return HttpResponse.json({ revision: 3 });
      }),
    );
    open();
    fireEvent.click(await screen.findByRole('switch'));
    expect(await screen.findByText('已停用「公共區照明」。')).toBeTruthy();
    expect(sent).toEqual({ enabled: false });
    expect(await screen.findByText('停用')).toBeTruthy();
  });

  it('用子系統篩選清單並顯示筆數', async () => {
    const other = item(1);
    const fan = {
      ...other,
      id: 's2',
      draft: {
        ...definition('07:00'),
        targets: [{ pointId: 'fan', kind: 'control' }],
      },
      published: null,
      targets: [
        {
          ...other.targets[0],
          pointId: 'fan',
          name: '排風機－啟停',
          subsystemId: 'hvac',
          pageId: 'p2',
        },
      ],
      next: null,
    };
    fan.draft.name = '排風排程';
    stored = [item(2), fan];
    server.use(
      http.get(url('/api/screens/:screen/snapshot'), () =>
        HttpResponse.json({
          equipment: [
            {
              id: 'e1',
              name: '公共照明',
              subsystemId: 'lighting',
              pageId: 'p1',
              points: [{ id: 'light', name: '迴路 1', writable: true }],
            },
            {
              id: 'e2',
              name: '排風機',
              subsystemId: 'hvac',
              pageId: 'p2',
              points: [{ id: 'fan', name: '啟停', writable: true }],
            },
          ],
          samples: [],
        }),
      ),
    );
    open();
    expect(await screen.findByText('2 / 2 筆')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('子系統'), {
      target: { value: 'hvac' },
    });
    expect(screen.getByText('1 / 2 筆')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '公共區照明' })).toBeNull();
    expect(screen.getByRole('button', { name: '排風排程' })).toBeTruthy();
  });
});
