// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  deleteOwnTemplate,
  loadOwnTemplates,
  saveOwnTemplate,
} from './template-library-source';

afterEach(() => vi.unstubAllGlobals());

function answer(body: unknown) {
  const request = vi.fn<(request: Request) => Promise<Response>>(() =>
    Promise.resolve(Response.json(body)),
  );
  vi.stubGlobal('fetch', request);
  return request;
}

const head = {
  id: 't1',
  revision: 2,
  name: '三迴路電表',
  protocol: 'modbus' as const,
  subsystemId: 'energy',
  loops: 3,
  loopStride: 100,
  registerBlock: 32,
  coilBlock: 512,
};
const stored = {
  ...head,
  meterKind: null,
  points: [
    {
      name: '電量',
      area: 'holdingRegister',
      address: 0,
      format: 'uint32',
      lowWordFirst: false,
      swapBytes: true,
      decimals: 0,
      unit: '',
      meterItem: null,
      writable: false,
    },
  ],
};
const own = {
  ...head,
  points: [
    {
      name: '電量',
      area: 'holdingRegister' as const,
      offset: 0,
      format: 'uint32' as const,
      swapBytes: true,
      decimals: 0,
      unit: '',
    },
  ],
};

it('讀取時換成設定檔的欄位，未填的省略', async () => {
  answer([stored]);
  expect(await loadOwnTemplates()).toEqual([own]);
});

it('儲存帶修訂號，識別碼在網址', async () => {
  const request = answer({ ...stored, revision: 3 });
  expect((await saveOwnTemplate(own)).revision).toBe(3);
  const sent = request.mock.calls[0]![0];
  expect([sent.method, new URL(sent.url).pathname]).toEqual([
    'PUT',
    '/api/device-templates/t1',
  ]);
  const body = (await sent.json()) as Record<string, unknown>;
  expect(body.revision).toBe(2);
  expect(body.id).toBeUndefined();
  expect(body.points).toEqual([
    {
      name: '電量',
      area: 'holdingRegister',
      address: 0,
      format: 'uint32',
      swapBytes: true,
      decimals: 0,
      unit: '',
    },
  ]);
});

it('刪除帶修訂號', async () => {
  const request = answer({});
  await deleteOwnTemplate(own);
  const sent = request.mock.calls[0]![0];
  expect([sent.method, new URL(sent.url).search]).toEqual([
    'DELETE',
    '?revision=2',
  ]);
});
