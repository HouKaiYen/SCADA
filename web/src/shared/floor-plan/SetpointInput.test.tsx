// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SetpointInput } from './controls';

afterEach(cleanup);

describe('SetpointInput', () => {
  it('以點位名稱標示設定值，不固定顯示溫度圖示', () => {
    const { container } = render(
      <SetpointInput
        label="風門開度"
        value={40}
        unit="%"
        onSubmit={() => {}}
      />,
    );
    expect(container.querySelector('.setpoint-input__label')?.textContent).toBe(
      '風門開度',
    );
    expect(container.querySelector('.equipment-icon')).toBeNull();
    expect(screen.getByLabelText('風門開度設定值')).toBeTruthy();
  });
});
