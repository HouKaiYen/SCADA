import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { ConflictError, createApiClient, ValidationError } from '@/shared/api';
import { loadPointBoard, savePointBoard } from './point-board-api';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const path = base + '/api/subsystem-graphics/fire/pages/p/board';

it('讀取版本與分區，伺服器未設定的欄位視為沒有', async () => {
  server.use(
    http.get(path, () =>
      HttpResponse.json({
        version: 2,
        sections: [
          {
            id: 's',
            title: '火警',
            columns: null,
            display: null,
            layout: null,
            items: [{ kind: 'point', id: 'a', display: null, at: null }],
          },
        ],
      }),
    ),
  );
  expect(await loadPointBoard('fire', 'p', client)).toStrictEqual({
    version: 2,
    sections: [
      { id: 's', title: '火警', items: [{ kind: 'point', id: 'a' }] },
    ],
  });
});

it('儲存時帶回版本，回傳伺服器儲存後的版本', async () => {
  let sent: unknown;
  server.use(
    http.put(path, async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json({ version: 3, sections: [] });
    }),
  );
  const saved = await savePointBoard(
    'fire',
    'p',
    { version: 2, sections: [] },
    client,
  );
  expect(sent).toEqual({ version: 2, sections: [] });
  expect(saved.version).toBe(3);
});

it('版本過期（409）與引用不存在（400）分別丟出對應的錯誤', async () => {
  server.use(
    http.put(path, () =>
      HttpResponse.json({ code: 'conflict' }, { status: 409 }),
    ),
  );
  const save = () =>
    savePointBoard('fire', 'p', { version: 1, sections: [] }, client);
  await expect(save()).rejects.toBeInstanceOf(ConflictError);
  server.use(
    http.put(path, () =>
      HttpResponse.json(
        { errors: { sections: ['有設備或點位已不存在'] } },
        { status: 400 },
      ),
    ),
  );
  await expect(save()).rejects.toBeInstanceOf(ValidationError);
});
