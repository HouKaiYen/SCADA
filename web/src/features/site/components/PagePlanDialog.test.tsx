// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { SitePage } from '../model/site-pages';
import { PagePlanDialog } from './PagePlanDialog';

const plan = { id: 'plan', name: 'b1.png', width: 800, height: 400 };
vi.mock('../api/site-source', async (original) => ({
  ...(await original<object>()),
  uploadPlan: async () => ({ ok: true, plan }),
}));

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(cleanup);

const pages = [
  { id: 'b1', name: 'B1', kind: 'plan' },
  { id: '1f', name: '1F', kind: 'plan' },
  { id: 'board', name: '消防總表', kind: 'board' },
] as SitePage[];

it('拖入圖檔後可套用到其他平面圖頁面，點位總表不列入也不會被套用', async () => {
  const onApply = vi.fn();
  render(
    <PagePlanDialog
      floor={pages[0]}
      pages={pages}
      onApply={onApply}
      onClose={() => undefined}
    />,
  );

  fireEvent.drop(screen.getByText(/把圖檔拖曳到這裡/).parentElement!, {
    dataTransfer: { files: [new File(['x'], 'b1.png')] },
  });
  fireEvent.click(await screen.findByText('全部頁面'));
  expect(screen.queryByText('消防總表')).toBeNull();
  fireEvent.click(screen.getByText('套用到 2 頁'));

  const applied = onApply.mock.calls[0][0] as SitePage[];
  expect(applied.map((page) => page.plan?.id)).toEqual([
    'plan',
    'plan',
    undefined,
  ]);
});
