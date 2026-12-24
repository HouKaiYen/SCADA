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
