// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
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
  return [...container.querySelectorAll('.graphic-legend-item')].map(
    (item) => ({
      text: item.lastElementChild?.textContent,
      frame: item
        .querySelector('.status-marker')
        ?.getAttribute('data-point-alarm'),
      badge: item
        .querySelector('.point-status-badge')
        ?.getAttribute('data-status'),
    }),
  );
}

it('目前沒有警報時，圖例仍說明警報的各種確認狀態與離線', () => {
  expect(legendOf([ahu]).slice(1)).toEqual([
    { text: '未觸發、沒有警報', frame: null, badge: undefined },
    {
      text: '已觸發、警報未確認',
      frame: 'unacknowledged',
      badge: 'unacknowledged',
    },
    {
      text: '警報已確認、尚未復歸',
      frame: 'acknowledged',
      badge: 'acknowledged',
    },
    {
      text: '警報已復歸但未確認：圖示恢復平時，請到「即時警報」確認',
      frame: null,
      badge: undefined,
    },
    { text: '通訊離線或資料無效', frame: null, badge: 'offline' },
    { text: '通訊已停用', frame: null, badge: 'disabled' },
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

it('本頁沒有設備時不顯示圖例', () => {
  expect(equipmentLegend([], [])).toEqual([]);
});
