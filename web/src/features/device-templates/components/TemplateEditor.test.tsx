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
