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
});
