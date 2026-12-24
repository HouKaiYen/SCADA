// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { applySubsystemSettings } from '../api/subsystem-store';
import { SubsystemList } from './SubsystemList';

afterEach(() => {
  cleanup();
  applySubsystemSettings({ enabled: {}, order: [] });
});

const open = () =>
  render(
    <MemoryRouter>
      <SubsystemList editing detail={(id) => <small>{id} 的設備</small>} />
    </MemoryRouter>,
  );

describe('圖控管理', () => {
  it('只列出已啟用的子系統，並顯示傳入的實際內容', () => {
    applySubsystemSettings({
      enabled: { hvac: true, safety: true },
      order: ['safety', 'hvac'],
    });
    open();
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual(
      [
        '安全safety 的設備',
        '空調hvac 的設備',
        expect.stringContaining('可靠度分析'),
      ],
    );
  });

  it('都沒有啟用時說明到哪裡啟用', () => {
    open();
    expect(
      screen.getByText('尚未啟用子系統，請先到「子系統及頁面」啟用。'),
    ).toBeTruthy();
  });
});
