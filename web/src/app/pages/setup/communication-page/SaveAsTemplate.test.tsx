// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { SaveAsTemplate } from './SaveAsTemplate';

afterEach(cleanup);

function show(assigned: number) {
  const router = createMemoryRouter([
    {
      path: '/',
      element: <SaveAsTemplate moduleId="m1" assigned={assigned} />,
    },
    { path: '/engineering/device-files', element: <p>編輯器</p> },
  ]);
  render(<RouterProvider router={router} />);
  return router;
}
const button = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: '存成設定檔' });

it('開啟設定檔編輯器並帶入這個模組', async () => {
  const router = show(3);
  fireEvent.click(button());
  expect(await screen.findByText('編輯器')).toBeTruthy();
  expect(router.state.location.search).toBe('?module=m1');
});

it('還沒有設備點位時不可使用並說明', () => {
  show(0);
  expect(button().disabled).toBe(true);
  expect(button().title).toBe('請先在 ③ 建立設備點位');
});
