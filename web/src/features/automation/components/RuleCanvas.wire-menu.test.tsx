// @vitest-environment jsdom
import { useState } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { buildCatalog } from '@/features/control-targets';
import { followingKinds, type RuleGraph } from '../model/rule-graph';
import { RuleCanvas } from './RuleCanvas';

afterEach(cleanup);

const catalog = buildCatalog(
  { equipment: [], points: [], modules: [], addresses: [] },
  [],
);

const initial: RuleGraph = {
  nodes: [
    { id: 'p', config: { kind: 'point', pointId: '' }, x: 16, y: 16 },
    {
      id: 't',
      config: { kind: 'time', days: [1], from: '18:00', to: '08:00' },
      x: 16,
      y: 160,
    },
  ],
  edges: [],
};

function Harness() {
  const [graph, setGraph] = useState(initial);
  return (
    <>
      <output data-testid="state">{JSON.stringify(graph)}</output>
      <RuleCanvas
        catalog={catalog}
        graph={graph}
        onChange={setGraph}
        readOnly={false}
        problems={[]}
      />
    </>
  );
}

const current = () =>
  JSON.parse(screen.getByTestId('state').textContent ?? '') as RuleGraph;

/** 從節點輸出拉線到畫布空白處放開。 */
function dropWire(label: RegExp, x = 400, y = 200) {
  const out = screen
    .getByLabelText(label)
    .querySelector<HTMLElement>('.rule-port--out')!;
  const board = document.querySelector('.rule-canvas__board')!;
  fireEvent.pointerDown(out, { clientX: 180, clientY: 40 });
  fireEvent.pointerMove(board, { clientX: x, clientY: y });
  fireEvent.pointerUp(board, { clientX: x, clientY: y });
}

const options = () =>
  within(screen.getByRole('menu'))
    .getAllByRole('menuitem')
    .map((item) => item.textContent);

describe('followingKinds', () => {
  it('只列出型別接得上的節點：點位只能接比較，成立／不成立可接判斷與動作', () => {
    expect(followingKinds('point')).toEqual(['compare']);
    const afterBool = [
      'and',
      'or',
      'not',
      'sustain',
      'offDelay',
      'action',
      'notify',
    ];
    expect(followingKinds('time')).toEqual(afterBool);
    expect(followingKinds('compare')).toEqual(afterBool);
    expect(followingKinds('action')).toEqual([]);
  });
});

describe('RuleCanvas 拉線到空白處', () => {
  it('跳出選單，選了就在放開的位置加上節點並接好線', () => {
    render(<Harness />);
    dropWire(/^點位/);
    expect(options()).toEqual(['比較']);
    fireEvent.click(screen.getByRole('menuitem', { name: '比較' }));

    const { nodes, edges } = current();
    expect(nodes).toHaveLength(3);
    expect(nodes[2].config.kind).toBe('compare');
    expect(nodes[2].x).toBe(400);
    expect(edges).toEqual([{ from: 'p', to: nodes[2].id, toPort: 'a' }]);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('加節點與接線是同一步，復原一次就回到原狀', () => {
    render(<Harness />);
    dropWire(/^時段/);
    fireEvent.click(screen.getByRole('menuitem', { name: '控制' }));
    expect(current().edges).toHaveLength(1);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(current()).toEqual(initial);
  });

  it('按 Esc 或點選單以外的地方取消，規則不變', () => {
    render(<Harness />);
    dropWire(/^時段/);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    dropWire(/^時段/);
    fireEvent.pointerDown(document.querySelector('.rule-canvas__board')!);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(current()).toEqual(initial);
  });

  it('開啟時焦點在第一項，可用上下鍵移動', () => {
    render(<Harness />);
    dropWire(/^時段/);
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1], { key: 'ArrowUp' });
    fireEvent.keyDown(items[0], { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[items.length - 1]);
  });
});
