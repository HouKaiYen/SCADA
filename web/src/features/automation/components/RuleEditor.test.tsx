// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCatalog } from '@/features/control-targets';
import type { AutomationRule } from '../model/rule';
import { RuleEditor } from './RuleEditor';

afterEach(cleanup);

const catalog = buildCatalog(
  { equipment: [], points: [], modules: [], addresses: [] },
  [],
);
const rule = (patch: Partial<AutomationRule> = {}): AutomationRule => ({
  id: 'r1',
  revision: 1,
  name: '夜間通知',
  enabled: false,
  draft: { nodes: [], edges: [] },
  ...patch,
});

const editor = (value: AutomationRule, readOnly = false) => (
  <RuleEditor
    catalog={catalog}
    rule={value}
    readOnly={readOnly}
    canToggle={false}
    busy={false}
    onSave={vi.fn()}
    onEnabled={vi.fn()}
    onDelete={vi.fn()}
  />
);
const name = () => screen.getByLabelText<HTMLInputElement>('規則名稱');

describe('RuleEditor 與伺服器內容同步', () => {
  it('沒有修改時跟上他人改過的內容', () => {
    const { rerender } = render(editor(rule()));
    rerender(editor(rule({ revision: 2, name: '別人改的' })));
    expect(name().value).toBe('別人改的');
  });

  it('編輯中保留自己的修改並標示未儲存', () => {
    const { rerender } = render(editor(rule()));
    fireEvent.change(name(), { target: { value: '我改的' } });
    rerender(editor(rule({ revision: 2, name: '別人改的' })));
    expect(name().value).toBe('我改的');
    expect(screen.getByText('有未儲存的變更。')).toBeTruthy();
  });

  it('可切換節點檢視；唯讀時沒有試算與操作按鈕', () => {
    render(editor(rule(), true));
    fireEvent.click(screen.getByRole('button', { name: '節點' }));
    expect(
      screen.getByRole('button', { name: '節點' }).getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getByLabelText('節點設定')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: '試算' })).toBeNull();
    expect(screen.queryByRole('button', { name: '儲存草稿' })).toBeNull();
  });
});
