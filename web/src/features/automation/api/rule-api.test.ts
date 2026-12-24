// @vitest-environment jsdom
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ValidationError } from '@/shared/api';
import { sameGraph } from '../model/rule';
import { loadRules, publishProblems, publishRule } from './rule-api';

const url = (path: string) => new URL(path, window.location.href).href;
const graph = {
  nodes: [
    {
      id: 'c',
      config: { kind: 'compare', op: 'gt', value: 28, value2: null },
      x: 0,
      y: 0,
    },
  ],
  edges: [],
};
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('連動規則 API', () => {
  it('清單轉成畫面用的規則：草稿名稱、未發布修改與即時狀態', async () => {
    server.use(
      http.get(url('/api/control/interlocks'), () =>
        HttpResponse.json([
          {
            id: 'r1',
            revision: 3,
            name: '火警停空調',
            enabled: true,
            draft: { name: '火警停空調（改）', ...graph },
            published: { name: '火警停空調', ...graph },
            hasUnpublishedChanges: true,
            pausedReason: null,
            lastTriggeredAt: '2026-12-24T01:00:00Z',
            state: { results: { c: true }, remaining: {}, reason: null },
          },
          {
            id: 'r2',
            revision: 1,
            name: '操作員只看得到已發布',
            enabled: false,
            draft: null,
            published: { name: '操作員只看得到已發布', ...graph },
            hasUnpublishedChanges: false,
            pausedReason: '已自動暫停',
            lastTriggeredAt: null,
            state: null,
          },
        ]),
      ),
    );
    const [first, second] = await loadRules();
    expect(first).toMatchObject({
      name: '火警停空調',
      draftName: '火警停空調（改）',
      revision: 3,
      hasDraft: true,
      lastTriggered: '2026-12-24T01:00:00Z',
      state: { results: { c: true } },
    });
    expect(first.draft.nodes[0].config).toEqual({
      kind: 'compare',
      op: 'gt',
      value: 28,
    });
    expect(second.draft).toEqual(second.published);
    expect(second.pausedReason).toBe('已自動暫停');
    expect(second.state).toBeUndefined();
  });

  it('發布檢查未通過時，問題對應到節點', async () => {
    server.use(
      http.post(url('/api/control/interlocks/r1/revisions'), () =>
        HttpResponse.json(
          {
            errors: { 'nodes.c': ['比較節點未接上輸入'] },
            details: [
              { nodeId: 'c', text: '比較節點未接上輸入' },
              { nodeId: null, text: '至少要有一個動作' },
            ],
          },
          { status: 400 },
        ),
      ),
    );
    const error = await publishRule('r1', 1).catch((reason) => reason);
    expect(error).toBeInstanceOf(ValidationError);
    expect(publishProblems(error)).toEqual([
      { nodeId: 'c', text: '比較節點未接上輸入' },
      { text: '至少要有一個動作' },
    ]);
  });

  it('比較內容時不受鍵的順序與省略的空值影響', () => {
    expect(
      sameGraph(graph as never, {
        edges: [],
        nodes: [
          {
            y: 0,
            x: 0,
            config: { value: 28, op: 'gt', kind: 'compare' },
            id: 'c',
          },
        ],
      }),
    ).toBe(true);
  });
});
