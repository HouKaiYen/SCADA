// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { afterEach, expect, it } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { confirmDiscard } from './ConfirmDialog';
import { PageTabs } from './PageTabs';

afterEach(cleanup);

function Harness({ dirty }: { dirty: boolean }) {
  return (
    <>
      <PageTabs
        label="頁面"
        pages={[
          { href: '/a', name: '甲' },
          { href: '/b', name: '乙' },
        ]}
        current="/a"
        onLeave={() => !dirty || confirmDiscard()}
      />
      <output>{useLocation().pathname}</output>
    </>
  );
}
const open = (dirty: boolean) =>
  render(
    <MemoryRouter initialEntries={['/a']}>
      <Harness dirty={dirty} />
    </MemoryRouter>,
  );
const path = () => screen.getByRole('status').textContent;

it('沒有未儲存的變更時直接切換', () => {
  open(false);
  fireEvent.click(screen.getByRole('link', { name: '乙' }));
  expect(path()).toBe('/b');
});

it('有未儲存的變更時先詢問，同意才切換', async () => {
  open(true);
  fireEvent.click(screen.getByRole('link', { name: '乙' }));
  await answerConfirm(false);
  expect(path()).toBe('/a');
  fireEvent.click(screen.getByRole('link', { name: '乙' }));
  await answerConfirm(true);
  expect(path()).toBe('/b');
});
