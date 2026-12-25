// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { toTemplateFile } from '../model/device-template-file';
import { importDevices } from '../api/device-import-source';
import { DeviceImportDialog } from './DeviceImportDialog';

vi.mock('../api/device-import-source', () => ({ importDevices: vi.fn() }));

beforeAll(() => {
  // jsdom 沒有實作對話框的開啟
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
});
afterEach(cleanup);

const file = toTemplateFile({
  id: 'pm',
  name: 'BACnet 電表',
  protocol: 'bacnet',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 2,
  loopStride: 10,
  registerBlock: 32,
  coilBlock: 256,
  points: [{ name: '功率', area: 'analogInput', offset: 1, unit: 'kW' }],
});

it('BACnet 型號填入 IP 後可匯入，訊息列出新增的 BACnet 設備', async () => {
  vi.mocked(importDevices).mockResolvedValue({
    connections: 0,
    modules: 1,
    equipment: 2,
    points: 2,
  });
  const onImported = vi.fn();
  render(
    <MemoryRouter>
      <DeviceImportDialog
        connections={[]}
        data={{ modules: [], addresses: [], equipment: [], points: [] }}
        onImported={onImported}
        onCancel={vi.fn()}
      />
    </MemoryRouter>,
  );
  const picked = new File([file], 'pm.json');
  picked.text = () => Promise.resolve(file);
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [picked] },
  });
  fireEvent.change(await screen.findByLabelText('IP'), {
    target: { value: '192.168.10.60' },
  });

  const button = screen.getByRole<HTMLButtonElement>('button', {
    name: '匯入 2 台設備',
  });
  expect(button.disabled).toBe(false);
  fireEvent.click(button);

  await vi.waitFor(() => expect(onImported).toHaveBeenCalled());
  expect(onImported.mock.calls[0]![0]).toBe(
    '已匯入「BACnet 電表」：2 台設備、2 個點位，新增 BACnet 設備 192.168.10.60。物件已建立，設備可在 ③ 調整。',
  );
});
