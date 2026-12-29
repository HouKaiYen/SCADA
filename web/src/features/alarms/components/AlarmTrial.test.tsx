// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { AlarmTrial, type Trial } from './AlarmTrial';

vi.mock('../model/alarm-sound', () => ({ playAlarmSound: () => undefined }));
afterEach(cleanup);

const reaction = { popup: true, sound: 'none', jump: true } as const;
const show = (trial: Partial<Trial>) =>
  render(
    <MemoryRouter>
      <AlarmTrial
        trial={{ level: '重大', title: '3F 火警', ...trial }}
        reaction={reaction}
        onClose={() => undefined}
      />
    </MemoryRouter>,
  );

it('有目標時說明會切到的畫面並可前往', () => {
  show({ page: '消防｜消防總表', href: '/monitoring/subsystems/fire?page=b' });
  expect(screen.getByText('同時將畫面切到「消防｜消防總表」。')).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toContain('page=b');
});

it('警報群組沒有放上點位總表：說明不會切換畫面', () => {
  show({ stay: '群組未放上點位總表，畫面不會切換。' });
  expect(screen.getByText('群組未放上點位總表，畫面不會切換。')).toBeTruthy();
});
