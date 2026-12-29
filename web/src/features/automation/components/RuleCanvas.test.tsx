// @vitest-environment jsdom
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCatalog } from '@/features/control-targets';
import type { RuleGraph } from '../model/rule-graph';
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
      config: {
        kind: 'time',
        days: [1, 2, 3, 4, 5],
        from: '18:00',
        to: '08:00',
      },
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
  initial = initialGraph,
  readOnly = false,
}: {
  initial?: RuleGraph;
  readOnly?: boolean;
}) {
  const [graph, setGraph] = useState<RuleGraph>(initial);
  return (
    <div>
      <output data-testid="state">{JSON.stringify(graph)}</output>
      <RuleCanvas
        catalog={catalog}
        graph={graph}
        onChange={setGraph}
        readOnly={readOnly}
        problems={[]}
      />
    </div>
  );
}

const currentGraph = (): RuleGraph =>
  JSON.parse(screen.getByTestId('state').textContent ?? '{}') as RuleGraph;

describe('RuleCanvas 復原與重做', () => {
  it('刪除節點後按 Ctrl+Z 復原，按 Ctrl+Y 與 Ctrl+Shift+Z 重做', () => {
    render(<Harness />);
    const node = screen.getByLabelText(/警報／紀錄/);
    fireEvent.focus(node);
    fireEvent.keyDown(node, { key: 'Delete' });
    expect(currentGraph().nodes).toHaveLength(1);
    expect(currentGraph().edges).toHaveLength(0);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(currentGraph().nodes).toHaveLength(2);
    expect(currentGraph().edges).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(currentGraph().nodes).toHaveLength(1);
    expect(currentGraph().edges).toHaveLength(0);

    fireEvent.keyDown(window, { key: 'z', metaKey: true });
    expect(currentGraph().nodes).toHaveLength(2);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(currentGraph().nodes).toHaveLength(1);
  });

  it('有新的編輯動作時清空重做堆疊', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '＋點位' }));
    expect(currentGraph().nodes).toHaveLength(3);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(currentGraph().nodes).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: '＋時段' }));
    expect(currentGraph().nodes).toHaveLength(3);

    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(currentGraph().nodes).toHaveLength(3);
    expect(currentGraph().nodes[2].config.kind).toBe('time');
  });

  it('單次連續拖曳移動合併為一筆歷史紀錄', () => {
    const { container } = render(<Harness />);
    const board = container.querySelector('.rule-canvas__board')!;
    const node = screen.getByLabelText(/警報／紀錄/);
    const startX = currentGraph().nodes[1].x;

    fireEvent.pointerDown(node, { clientX: 250, clientY: 30 });
    fireEvent.pointerMove(board, { clientX: 280, clientY: 30 });
    fireEvent.pointerMove(board, { clientX: 330, clientY: 30 });
    fireEvent.pointerUp(board);

    const movedX = currentGraph().nodes[1].x;
    expect(movedX).toBeGreaterThan(startX);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(currentGraph().nodes[1].x).toBe(startX);

    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(currentGraph().nodes[1].x).toBe(movedX);
  });

  it('焦點在輸入欄位內時保留瀏覽器原生復原而不復原畫布', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: '＋點位' }));
    expect(currentGraph().nodes).toHaveLength(3);

    const notifyNode = screen.getByLabelText(/警報／紀錄/);
    fireEvent.focus(notifyNode);
    const input = screen.getByLabelText('說明');

    const cancelled = !fireEvent.keyDown(input, { key: 'z', ctrlKey: true });
    expect(cancelled).toBe(false);
    expect(currentGraph().nodes).toHaveLength(3);
  });

  it('唯讀模式不啟用復原與重做', () => {
    render(<Harness readOnly />);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(currentGraph().nodes).toHaveLength(2);
  });
});

const compareGraph: RuleGraph = {
  nodes: [
    { id: 'p1', config: { kind: 'point', pointId: 'ret' }, x: 16, y: 16 },
    { id: 'p2', config: { kind: 'point', pointId: 'set' }, x: 16, y: 120 },
    {
      id: 'al',
      config: { kind: 'alarm', source: 'group', id: 'x' },
      x: 16,
      y: 220,
    },
    {
      id: 'c',
      config: { kind: 'compare', op: 'gt', value: null },
      x: 240,
      y: 16,
    },
  ],
  edges: [{ from: 'p1', to: 'c' }],
};

const wireTo = (from: Element, target: Element) => {
  fireEvent.pointerDown(from.querySelector('.rule-port--out')!);
  fireEvent.pointerUp(target);
};

describe('RuleCanvas 比較兩個點位', () => {
  it('比較節點顯示 a、b 兩個輸入接點', () => {
    const { container } = render(<Harness initial={compareGraph} />);
    expect(container.querySelectorAll('[data-port]')).toHaveLength(2);
    expect(container.querySelector('[data-port="a"]')).toBeTruthy();
    expect(container.querySelector('[data-port="b"]')).toBeTruthy();
  });

  it('拖到 b 接點會以 b 埠連線，a 的連線不變', () => {
    const { container } = render(<Harness initial={compareGraph} />);
    const from = container.querySelectorAll('.rule-node')[1];
    wireTo(from, container.querySelector('[data-port="b"]')!);
    expect(currentGraph().edges).toContainEqual({
      from: 'p2',
      to: 'c',
      toPort: 'b',
    });
    expect(currentGraph().edges).toContainEqual({ from: 'p1', to: 'c' });
  });

  it('警報（布林）拖到 b 被拒絕並顯示原因', () => {
    const { container } = render(<Harness initial={compareGraph} />);
    const from = container.querySelectorAll('.rule-node')[2];
    wireTo(from, container.querySelector('[data-port="b"]')!);
    expect(currentGraph().edges).toHaveLength(1);
    expect(screen.getByText(/無法連接：.*比較/)).toBeTruthy();
  });
});
