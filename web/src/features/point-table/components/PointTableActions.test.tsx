// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from 'vitest';
import {
  previewPointTable,
  type PointTablePreview,
} from '../api/point-table-source';
import { PointTableActions } from './PointTableActions';

// jsdom 的 FormData 無法經 fetch 送出；上傳由 point-table.mjs 情境驗證
vi.mock(import('../api/point-table-source'), async (original) => ({
  ...(await original()),
  previewPointTable: vi.fn(),
}));

const server = setupServer();
const applied: string[] = [];
let preview: PointTablePreview;
let refusal: string | undefined;

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  // jsdom 沒有實作對話框的開啟與關閉
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});
beforeEach(() => {
  applied.length = 0;
  refusal = undefined;
  preview = { id: 'i1', problems: [], equipment: [], newAddresses: 0 };
  vi.mocked(previewPointTable).mockImplementation(() =>
    Promise.resolve(preview),
  );
  server.use(
    http.patch('*/api/equipment/point-table-imports/:id', ({ params }) => {
      applied.push(String(params.id));
      return refusal
        ? HttpResponse.json(
            { code: 'importOutdated', detail: refusal },
            {
              status: 409,
              headers: { 'Content-Type': 'application/problem+json' },
            },
          )
        : HttpResponse.json({ ...preview, status: 'applied' });
    }),
  );
});
afterEach(() => {
  server.resetHandlers();
  cleanup();
});
afterAll(() => server.close());

async function pick(onImported = vi.fn()) {
  render(<PointTableActions onImported={onImported} />);
  fireEvent.click(screen.getByRole('button', { name: '匯入設備點位表' }));
  fireEvent.change(await screen.findByLabelText('選擇設備點位表…'), {
    target: { files: [new File(['x'], '現場點表.xlsx')] },
  });
  await screen.findByText('現場點表.xlsx');
  return onImported;
}
const applyButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: /^套用/ });

it('提供目前點表的下載', () => {
  render(<PointTableActions onImported={vi.fn()} />);
  expect(
    screen.getByRole('link', { name: '下載設備點位表' }).getAttribute('href'),
  ).toBe('/api/equipment/point-table');
});

it('預覽列出新增與修改的設備、點位和欄位，按套用才寫入', async () => {
  preview = {
    ...preview,
    newAddresses: 2,
    equipment: [
      {
        name: 'AHU-01',
        subsystem: '空調',
        page: '1F',
        added: true,
        points: [{ point: '溫度', added: true, changes: [] }],
      },
      {
        name: '水泵',
        subsystem: '消防',
        page: null,
        added: false,
        points: [{ point: '壓力', added: false, changes: ['單位', '倍率'] }],
      },
    ],
  };
  const onImported = await pick();

  expect(
    await screen.findByText(
      '新增 1 台設備、1 個點位，修改 1 個點位，新建 2 個通訊位址。',
    ),
  ).toBeTruthy();
  expect(screen.getByText('壓力').closest('li')?.textContent).toContain(
    '修改單位、倍率',
  );
  expect(applied).toEqual([]);

  fireEvent.click(applyButton());
  await vi.waitFor(() =>
    expect(onImported).toHaveBeenCalledWith(
      '已匯入設備點位表：新增 1 台設備、1 個點位，修改 1 個點位，新建 2 個通訊位址。',
    ),
  );
  expect(applied).toEqual(['i1']);
});

it('有問題時列出列號與原因，不可套用', async () => {
  preview = {
    ...preview,
    problems: [
      { row: 5, message: '沒有模組「IO-9」' },
      { row: null, message: '點表是空的' },
    ],
  };
  await pick();

  expect(await screen.findByText('第 5 列：沒有模組「IO-9」')).toBeTruthy();
  expect(screen.getByText('點表是空的')).toBeTruthy();
  expect(applyButton().disabled).toBe(true);
});

it('內容與目前相同時說明沒有變更', async () => {
  await pick();

  expect(
    await screen.findByText('設備點位表與目前的設定相同，沒有需要套用的變更。'),
  ).toBeTruthy();
  expect(applyButton().disabled).toBe(true);
});

it('套用被拒絕時顯示原因，視窗保持開啟並須重新選檔', async () => {
  preview = {
    ...preview,
    equipment: [
      {
        name: 'AHU-01',
        subsystem: '空調',
        page: '1F',
        added: false,
        points: [{ point: '溫度', added: false, changes: ['單位'] }],
      },
    ],
  };
  refusal = '預覽後設備已被修改，請重新匯入確認內容。';
  const onImported = await pick();
  await screen.findByText('修改 1 個點位。');
  fireEvent.click(applyButton());

  expect(await screen.findByText(refusal)).toBeTruthy();
  expect(onImported).not.toHaveBeenCalled();
  expect(applyButton().disabled).toBe(true);
});
