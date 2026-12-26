// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCatalog } from '@/features/control-targets';
import type { RuleForm } from '../model/rule-graph';
import { RuleFormEditor } from './RuleFormEditor';

afterEach(cleanup);

const base = buildCatalog(
  { equipment: [], points: [], modules: [], addresses: [] },
  [],
);
const catalog = {
  ...base,
  point: (id: string) => ({
    id,
    label: '回風溫度',
    unit: '℃',
    writable: false,
    arming: false,
    subsystemId: 's',
    pageId: 'p',
  }),
};

const withPoint: RuleForm = {
  when: {
    type: 'group',
    op: 'and',
    items: [{ type: 'point', pointId: 'ret', op: 'gt', value: 26 }],
  },
  sustain: 0,
  offDelay: 0,
  actions: [],
};

describe('RuleFormEditor 比較對象', () => {
  it('比較對象可由固定值改為點位，並清除固定值', () => {
    const onChange = vi.fn();
    render(
      <RuleFormEditor
        catalog={catalog}
        initial={withPoint}
        readOnly={false}
        onChange={onChange}
      />,
    );
    fireEvent.change(screen.getByLabelText('比較對象'), {
      target: { value: 'point' },
    });
    const next = onChange.mock.calls.at(-1)![0] as RuleForm;
    expect(next.when.items[0]).toMatchObject({
      type: 'point',
      value: null,
      valuePointId: '',
    });
    expect(screen.getByLabelText('比較點位')).toBeTruthy();
    expect(screen.queryByLabelText('值')).toBeNull();
  });

  it('比較對象排在比較方式之後、數值之前', () => {
    render(
      <RuleFormEditor
        catalog={catalog}
        initial={withPoint}
        readOnly={false}
        onChange={vi.fn()}
      />,
    );
    const target = screen.getByLabelText('比較對象');
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(
      screen.getByLabelText('比較').compareDocumentPosition(target) & follows,
    ).toBeTruthy();
    expect(
      target.compareDocumentPosition(screen.getByLabelText('值')) & follows,
    ).toBeTruthy();
  });
});

describe('RuleFormEditor 條件與動作', () => {
  const open = () => {
    const onChange = vi.fn();
    render(
      <RuleFormEditor
        catalog={catalog}
        initial={withPoint}
        readOnly={false}
        onChange={onChange}
      />,
    );
    return () => onChange.mock.calls.at(-1)![0] as RuleForm;
  };
  const click = (name: string, index = 0) =>
    fireEvent.click(screen.getAllByRole('button', { name })[index]);

  it('群組最多巢狀兩層，新群組用相反的組合方式，可移除', () => {
    const last = open();
    click('＋群組');
    expect(last().when.items[1]).toEqual({
      type: 'group',
      op: 'or',
      items: [],
    });
    click('＋群組', 1);
    expect(screen.getAllByRole('button', { name: '＋群組' })).toHaveLength(2);
    click('移除條件群組 2');
    expect(last().when.items).toHaveLength(1);
  });

  it('新增、改類型、反向與移除條件', () => {
    const last = open();
    click('＋條件');
    fireEvent.change(screen.getAllByLabelText('條件')[1], {
      target: { value: 'time' },
    });
    expect(last().when.items[1]).toMatchObject({
      type: 'time',
      from: '18:00',
      to: '08:00',
    });
    fireEvent.click(screen.getAllByRole('checkbox', { name: '反向' })[1]);
    expect(last().when.items[1]).toMatchObject({ negate: true });
    click('移除條件 2');
    expect(last().when.items).toHaveLength(1);
  });

  it('新增與移除控制動作、警報／紀錄與時間', () => {
    const last = open();
    click('＋控制');
    expect(last().actions).toEqual([
      { pointId: '', arming: false, onTrue: null, onFalse: null },
    ]);
    click('移除動作 1');
    expect(last().actions).toEqual([]);
    click('＋警報／紀錄');
    fireEvent.change(screen.getByLabelText('說明'), {
      target: { value: '火警' },
    });
    expect(last().notices).toEqual([{ level: '一般', text: '火警' }]);
    click('移除警報／紀錄 1');
    expect(last().notices).toEqual([]);
    fireEvent.change(screen.getByLabelText('連續成立'), {
      target: { value: '30' },
    });
    fireEvent.change(screen.getByLabelText('解除後再維持'), {
      target: { value: '5' },
    });
    expect(last()).toMatchObject({ sustain: 30, offDelay: 5 });
  });
});
