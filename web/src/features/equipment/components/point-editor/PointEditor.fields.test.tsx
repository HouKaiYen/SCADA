// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import type { Address } from '@/features/communication';
import { emptyAlarm } from '@/features/equipment/model/point-draft';
import {
  type EquipmentData,
  type Point,
} from '@/features/equipment/model/equipment';
import { PointEditor } from './PointEditor';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const address = (area: Address['area']): Address => ({
  id: 'a1',
  moduleId: 'm1',
  area,
  offset: 0,
  note: '',
});
const bitPoint: Point = {
  id: 'p1',
  addressId: 'a1',
  equipmentId: 'e1',
  pointName: '啟停',
  writable: true,
  decode: { kind: 'bit' },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
};
const links = {
  usageWarning: () => '有排程使用',
  controlSummary: () => null,
  alarmTargetField: () => null,
};

function show(point: Point, area: Address['area'] = 'coil') {
  const data: EquipmentData = {
    modules: [],
    addresses: [address(area)],
    equipment: [{ id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: '' }],
    points: [point],
  };
  const onChange = vi.fn<(next: EquipmentData) => void>();
  const onRemoved = vi.fn();
  render(
    <PointEditor
      point={point}
      address={address(area)}
      data={data}
      onChange={onChange}
      onRemoved={onRemoved}
      links={links}
    />,
  );
  const changed = () => onChange.mock.lastCall?.[0].points[0];
  return { onChange, onRemoved, changed };
}
const choose = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('PointEditor 的欄位', () => {
  it('改為唯讀前確認受影響的使用處，取消時不送出', async () => {
    const { onChange, changed } = show(bitPoint);
    choose('讀寫', 'read');
    await answerConfirm(false);
    expect(onChange).not.toHaveBeenCalled();
    choose('讀寫', 'read');
    await answerConfirm(true);
    expect(changed()?.writable).toBe(false);
  });

  it('控制方式、實際值與訊號反向寫回點位', () => {
    const { changed } = show(bitPoint);
    choose('控制方式', 'button');
    expect(changed()?.pulse).toBe(true);
    fireEvent.click(screen.getByLabelText('訊號反向（常閉接點）'));
    expect(changed()?.decode).toEqual({ kind: 'bit', invert: true });
  });

  it('暫存器改解碼方式時重設警報條件', () => {
    const { changed } = show(
      { ...bitPoint, writable: false, decode: { kind: 'registerBit', bit: 0 } },
      'holdingRegister',
    );
    choose('方式', 'codeMap');
    expect(changed()?.decode.kind).toBe('codeMap');
    expect(changed()?.alarm.condition).toBe('code');
  });

  it('移除點位需確認', async () => {
    const { onChange, onRemoved } = show(bitPoint);
    const remove = screen.getByRole('button', { name: /^移除此點位/ });
    fireEvent.click(remove);
    await answerConfirm(false);
    expect(onRemoved).not.toHaveBeenCalled();
    fireEvent.click(remove);
    await answerConfirm(true);
    expect(onChange.mock.lastCall?.[0].points).toEqual([]);
    expect(onRemoved).toHaveBeenCalledOnce();
  });
});
