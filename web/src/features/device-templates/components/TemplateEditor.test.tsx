// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { DeviceTemplate } from '../model/device-template';
import { TemplateEditor } from './TemplateEditor';

afterEach(cleanup);

const template: DeviceTemplate = {
  id: 'pm',
  name: '電表',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 1,
  loopStride: 10,
  registerBlock: 64,
  coilBlock: 512,
  points: [
    {
      name: '電壓',
      area: 'holdingRegister',
      offset: 0,
      format: 'uint16',
      decimals: 1,
      unit: 'V',
    },
  ],
};

const pickFormat = (format: string) => {
  const onChange = vi.fn();
  render(<TemplateEditor value={template} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('第 1 點型別'), {
    target: { value: format },
  });
  return (onChange.mock.calls[0]![0] as DeviceTemplate).points[0];
};

it('改選浮點數時小數位歸零，避免實際值又被除一次', () => {
  expect(pickFormat('float32')).toMatchObject({
    format: 'float32',
    decimals: 0,
  });
});

it('改選其他整數型別時保留小數位', () => {
  expect(pickFormat('uint32')).toMatchObject({ format: 'uint32', decimals: 1 });
});

it('說明小數位是換算用，浮點數填 0', () => {
  render(<TemplateEditor value={template} onChange={vi.fn()} />);
  expect(screen.getByText(/小數位.*2205.*220\.5.*float.*填 0/)).toBeTruthy();
});

it('新增點位接在上一點之後，移除後送出其餘點位', () => {
  const onChange = vi.fn<(next: DeviceTemplate) => void>();
  render(<TemplateEditor value={template} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: '＋ 點位' }));
  expect(onChange.mock.lastCall?.[0].points[1]).toMatchObject({
    offset: 1,
    format: 'uint16',
  });
  fireEvent.click(screen.getByRole('button', { name: '移除第 1 點 電壓' }));
  expect(onChange.mock.lastCall?.[0].points).toEqual([]);
});

it('設定檔有問題時列在下方', () => {
  render(
    <TemplateEditor value={{ ...template, name: '' }} onChange={vi.fn()} />,
  );
  expect(screen.getByRole('list', { name: '設定檔問題' })).toBeTruthy();
});

it('可設定低字組在前與位元組交換；16 位元不適用低字組在前', () => {
  const onChange = vi.fn();
  const edit = (format: 'uint16' | 'uint32') => {
    cleanup();
    render(
      <TemplateEditor
        value={{
          ...template,
          points: [{ ...template.points[0]!, format, lowWordFirst: true }],
        }}
        onChange={onChange}
      />,
    );
  };
  const box = (name: string) =>
    screen.getByRole<HTMLInputElement>('checkbox', { name });
  const last = () =>
    (onChange.mock.lastCall![0] as DeviceTemplate).points.at(-1);

  edit('uint16');
  expect([
    box('第 1 點低字組在前').disabled,
    box('第 1 點低字組在前').checked,
  ]).toEqual([true, false]);
  fireEvent.click(box('第 1 點位元組交換'));
  expect(last()).toMatchObject({ swapBytes: true });

  edit('uint32');
  expect(box('第 1 點低字組在前').checked).toBe(true);
  fireEvent.click(box('第 1 點低字組在前'));
  expect(last()).toMatchObject({ lowWordFirst: false });
  fireEvent.click(screen.getByRole('button', { name: '＋ 點位' }));
  expect(last()).toMatchObject({ format: 'uint32', lowWordFirst: true });
  fireEvent.change(screen.getByLabelText('第 1 點型別'), {
    target: { value: 'int16' },
  });
  expect(last()?.lowWordFirst).toBeUndefined();
});
