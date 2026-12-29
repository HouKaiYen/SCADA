// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCatalog } from '@/features/control-targets';
import type { NodeResult, RuleGraph } from '../model/rule-graph';
import { RuleCanvas } from './RuleCanvas';

afterEach(cleanup);

const catalog = buildCatalog(
  { equipment: [], points: [], modules: [], addresses: [] },
  [],
);

const initialGraph: RuleGraph = {
  nodes: [
    {
      id: 'n1',
      config: { kind: 'time', days: [1], from: '18:00', to: '08:00' },
      x: 16,
      y: 16,
    },
    {
      id: 'n2',
      config: { kind: 'notify', level: '一般', text: '下班通知' },
      x: 240,
      y: 16,
    },
  ],
  edges: [{ from: 'n1', to: 'n2' }],
};

function Harness({
  readOnly = false,
  results,
}: {
  readOnly?: boolean;
  results?: Record<string, NodeResult>;
}) {
  const [graph, setGraph] = useState(initialGraph);
  return (
    <>
      <output data-testid="state">{JSON.stringify(graph)}</output>
      <RuleCanvas
        catalog={catalog}
        graph={graph}
        onChange={setGraph}
        readOnly={readOnly}
        results={results}
        problems={[{ nodeId: 'n2', text: '缺少設定' }]}
      />
    </>
  );
}

const current = () =>
  JSON.parse(screen.getByTestId('state').textContent ?? '') as RuleGraph;
const notify = () => screen.getByLabelText(/^警報／紀錄：/);

describe('RuleCanvas 節點編輯', () => {
  it('方向鍵移動節點，按住 Shift 走大步', () => {
    render(<Harness />);
    fireEvent.keyDown(notify(), { key: 'ArrowRight' });
    fireEvent.keyDown(notify(), { key: 'ArrowDown', shiftKey: true });
    expect(current().nodes[1]).toMatchObject({ x: 248, y: 56 });
  });

  it('選取連線後可由側欄刪除', () => {
    const { container } = render(<Harness />);
    fireEvent.pointerDown(container.querySelector('.rule-wire__hit')!);
    fireEvent.click(screen.getByRole('button', { name: '刪除連線' }));
    expect(current().edges).toHaveLength(0);
    expect(screen.getByText('選取節點以設定內容與連線。')).toBeTruthy();
  });

  it('新增節點避開已有節點並選取新節點', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '＋點位' }));
    fireEvent.click(screen.getByRole('button', { name: '＋點位' }));
    const [, , first, second] = current().nodes;
    expect(first.x).toBe(second.x);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it('縮放限制在 50% 到 150%，按百分比回到 100%', () => {
    render(<Harness />);
    const zoomIn = screen.getByRole('button', { name: '放大' });
    for (let i = 0; i < 7; i++) fireEvent.click(zoomIn);
    fireEvent.click(screen.getByRole('button', { name: '150%' }));
    const zoomOut = screen.getByRole('button', { name: '縮小' });
    for (let i = 0; i < 7; i++) fireEvent.click(zoomOut);
    expect(screen.getByRole('button', { name: '50%' })).toBeTruthy();
  });

  it('顯示問題、試算結果與剩餘秒數', () => {
    const { container } = render(
      <Harness
        results={{ n1: { value: true }, n2: { value: false, remaining: 5 } }}
      />,
    );
    expect(notify().getAttribute('aria-label')).toContain('（缺少設定）');
    expect(notify().dataset.problem).toBe('true');
    expect(notify().dataset.state).toBe('false');
    expect(screen.getByText('不成立（還有 5 秒）')).toBeTruthy();
    expect(screen.getByText('成立')).toBeTruthy();
    expect(container.querySelector('g')?.getAttribute('data-state')).toBe(
      'true',
    );
  });

  it('唯讀模式沒有新增與排列按鈕，也不能移動或選取連線', () => {
    const { container } = render(<Harness readOnly />);
    expect(screen.queryByRole('button', { name: '＋點位' })).toBeNull();
    expect(screen.queryByRole('button', { name: '自動排列' })).toBeNull();
    fireEvent.keyDown(notify(), { key: 'ArrowRight' });
    fireEvent.pointerDown(container.querySelector('.rule-wire__hit')!);
    expect(current()).toEqual(initialGraph);
    expect(screen.queryByRole('button', { name: '刪除連線' })).toBeNull();
  });
});
