// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import type { Equipment } from '@/features/equipment';
import { GraphicBoard } from '@/features/graphics/components/GraphicBoard';
import { equipmentLegend } from './equipment-legend';

afterEach(cleanup);

const ahu: Equipment = {
  id: 'ahu',
  name: 'AHU-01',
  subsystemId: 'hvac',
  pageId: 'p',
  icon: 'fan',
};

function legendOf(equipment: readonly Equipment[]) {
  const { container } = render(
    <GraphicBoard legend={equipmentLegend(equipment, [])}>圖面</GraphicBoard>,
  );
  return [...container.querySelectorAll('.plan-legend__item')].map((item) => ({
    text: item.lastElementChild?.textContent,
    frame: item
      .querySelector('.status-marker')
      ?.getAttribute('data-point-alarm'),
    badge: item
      .querySelector('.point-status-badge')
      ?.getAttribute('data-status'),
  }));
}

it('目前沒有警報時，圖例仍說明警報的各種確認狀態與離線', () => {
  expect(legendOf([ahu]).slice(1)).toEqual([
    { text: '正常（含已復歸未確認）', frame: null, badge: undefined },
    {
      text: '警報未確認',
      frame: 'unacknowledged',
      badge: 'unacknowledged',
    },
    {
      text: '警報已確認',
      frame: 'acknowledged',
      badge: 'acknowledged',
    },
    { text: '離線', frame: null, badge: 'offline' },
    { text: '通訊停用', frame: null, badge: 'disabled' },
  ]);
});

it('有狀態點位的設備分別說明運轉與停止', () => {
  const texts = legendOf([{ ...ahu, runPointId: 'run' }]).map(
    ({ text }) => text,
  );
  expect(texts.slice(0, 2)).toEqual([
    expect.stringMatching(/停止|停/),
    expect.stringMatching(/運轉/),
  ]);
});

it('圖例直接顯示在平面圖上方，不需點開', () => {
  render(<GraphicBoard legend={equipmentLegend([ahu], [])}>圖面</GraphicBoard>);
  const legend = screen.getByRole('list', { name: '本頁圖例' });
  expect(legend.closest('details')).toBeNull();
  expect(
    legend.compareDocumentPosition(screen.getByText('圖面')) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

it('只列本頁用到的設備圖示', () => {
  const texts = legendOf([ahu, { ...ahu, id: 'ahu-2' }]).map(
    ({ text }) => text,
  );
  expect(texts).toHaveLength(6);
});

it('本頁沒有設備時不顯示圖例', () => {
  expect(equipmentLegend([], [])).toEqual([]);
});
