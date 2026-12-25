// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EquipmentData } from '../model/equipment';
import { AddressCheck } from './AddressCheck';

afterEach(cleanup);

const data: EquipmentData = {
  modules: [
    { id: 'm1', connectionId: 'c1', name: 'M1', unitId: 1, online: true },
  ],
  addresses: [
    { id: 'a1', moduleId: 'm1', area: 'coil', offset: 0, note: '備用' },
  ],
  equipment: [{ id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: '' }],
  points: [],
};
const links = {
  usageWarning: () => '',
  controlSummary: () => null,
  alarmTargetField: () => null,
};

describe('AddressCheck', () => {
  it('點選未使用的位址後可分配為點位', () => {
    const onChange = vi.fn<(next: EquipmentData) => void>();
    render(<AddressCheck data={data} onChange={onChange} links={links} />);
    expect(screen.getByText('未使用')).toBeTruthy();
    fireEvent.click(screen.getByRole('row', { name: /備用/ }));
    fireEvent.click(screen.getByRole('button', { name: '＋ 分配為點位' }));
    expect(onChange.mock.lastCall?.[0].points).toMatchObject([
      { addressId: 'a1', equipmentId: 'e1' },
    ]);
  });
});
