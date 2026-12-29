// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SitePageList } from './SitePageList';

afterEach(cleanup);

it('可以新增點位總表頁面', () => {
  const onChange = vi.fn();
  render(
    <SitePageList
      pages={[]}
      errors={{}}
      usersOf={() => []}
      onChange={onChange}
    />,
  );
  fireEvent.change(screen.getByLabelText('新增頁面'), {
    target: { value: '受信總機' },
  });
  fireEvent.click(screen.getByRole('button', { name: '新增為點位總表' }));
  expect(onChange).toHaveBeenCalledWith([
    expect.objectContaining({ name: '受信總機', kind: 'board' }),
  ]);
});
