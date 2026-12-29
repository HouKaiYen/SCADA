// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { captureDownloads } from '@/shared/test';
import { SaveAsTemplate } from './SaveAsTemplate';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('不需設備點位即可下載模組原始位址與讀取設定', async () => {
  const downloads = captureDownloads();
  render(
    <SaveAsTemplate
      module={{
        id: 'm1',
        connectionId: 'c1',
        name: 'IO-1',
        unitId: 10,
        online: true,
        registerBlock: 24,
      }}
      addresses={[
        { id: 'a1', moduleId: 'm1', area: 'coil', offset: 12, note: '回授' },
        { id: 'a2', moduleId: 'm2', area: 'coil', offset: 42, note: '' },
      ]}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: '存成通訊模組設定檔' }));
  expect(JSON.parse(await downloads[0]!.blob.text())).toEqual({
    format: 'scada-communication-module-template',
    version: 1,
    protocol: 'modbus',
    name: 'IO-1',
    registerBlock: 24,
    coilBlock: 512,
    addresses: [{ area: 'coil', offset: 12, note: '回授' }],
  });
});
