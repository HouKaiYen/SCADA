// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { SaveAsTemplate } from './SaveAsTemplate';

afterEach(cleanup);

it('通訊模組的儲存按鈕開啟通訊模組編輯分頁並帶入來源', async () => {
  const router = createMemoryRouter([
    { path: '/', element: <SaveAsTemplate moduleId="m1" /> },
    { path: '/engineering/device-files', element: <p>設定檔編輯器</p> },
  ]);
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole('button', { name: '存成通訊模組設定檔' }));
  expect(await screen.findByText('設定檔編輯器')).toBeTruthy();
  expect(router.state.location.search).toBe('?kind=module&source=m1');
});
