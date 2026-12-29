// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { emptyAlarm, type EquipmentData } from '@/features/equipment';
import { EquipmentSection } from './EquipmentSection';

let claim: { status: string; holder?: string } = { status: 'held' };
vi.mock('@/features/equipment/api/edit-locks', () => ({
  useEditClaim: () => ({ state: claim, recheck: vi.fn() }),
  useEditLocks: () => ({ data: [] }),
}));
vi.mock('@/features/equipment/hooks/use-equipment-readings', () => ({
  useEquipmentReadings: () => undefined,
}));
vi.mock('@/features/equipment/components/EquipmentPreview', () => ({
  EquipmentPreview: () => <div>設備預覽</div>,
}));
vi.mock('@/features/equipment/components/PagePlacementFields', () => ({
  EquipmentPagesField: () => <div>設備頁面</div>,
  PointPagesField: () => <div>點位頁面</div>,
}));
vi.mock('@/features/equipment/components/point-editor/PointEditor', () => ({
  PointEditor: ({ point }: { point: { pointName: string } }) => (
    <div>編輯 {point.pointName}</div>
  ),
}));
vi.mock('@/features/equipment/components/point-editor/AddressPicker', () => ({
  AddressPicker: ({
    title,
    onPick,
  }: {
    title: string;
    onPick: (picked: object) => void;
  }) => (
    <div>
      <p>{title}</p>
      <button type="button" onClick={() => onPick(address('a2', 1))}>
        挑選 a2
      </button>
    </div>
  ),
}));
vi.mock('@/features/energy', () => ({ MeterPreview: () => <div>表計</div> }));
vi.mock('@/features/lighting', () => ({
  LightingEquipmentPreview: () => <div>照明預覽</div>,
}));
vi.mock('@/features/point-board', () => ({ useBoardPlacement: () => ({}) }));
vi.mock('./point-links', () => ({
  pointLinks: {
    usageWarning: () => '',
    controlSummary: () => null,
    alarmTargetField: () => null,
  },
}));

const point = (id: string, addressId: string, pointName: string) => ({
  id,
  addressId,
  equipmentId: 'e1',
  pointName,
  writable: false,
  decode: { kind: 'bit' as const },
  offText: '停止',
  onText: '運轉',
  unit: '',
  alarm: emptyAlarm,
});
function address(id: string, offset: number) {
  return {
    id,
    moduleId: 'm1',
    area: (id.startsWith('r') ? 'holdingRegister' : 'coil') as
      'coil' | 'holdingRegister',
    offset,
    note: '',
  };
}
const initial: EquipmentData = {
  modules: [
    { id: 'm1', connectionId: 'c1', name: 'M1', unitId: 1, online: true },
  ],
  addresses: [address('a1', 0), address('a2', 1)],
  equipment: [
    { id: 'e1', name: 'AHU-01', subsystemId: 'hvac', pageId: '' },
    { id: 'e2', name: '冰水主機', subsystemId: 'hvac', pageId: '' },
  ],
  points: [point('p1', 'a1', '運轉')],
};

let latest = initial;
function Harness({ start }: { start: EquipmentData }) {
  const [data, setData] = useState(start);
  return (
    <EquipmentSection
      data={data}
      onChange={(next) => {
        latest = next;
        setData(next);
      }}
      onCheckAddress={vi.fn()}
      onImported={vi.fn()}
    />
  );
}
const show = (start = initial) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Harness start={start} />
    </QueryClientProvider>,
  );
const button = (name: string | RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  latest = initial;
  claim = { status: 'held' };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('EquipmentSection', () => {
  it('從設備的通訊來源開啟設備設定檔編輯器', () => {
    show();
    const form = button('存成設備設定檔').closest('form')!;
    expect(form.getAttribute('action')).toBe('/engineering/device-files');
    expect(new FormData(form).get('module')).toBe('m1');
  });
  it.each([
    { subsystemId: 'hvac', home: true, icon: true, status: true },
    { subsystemId: 'energy', home: false, icon: false, status: false },
    { subsystemId: 'lighting', home: true, icon: true, status: false },
  ])(
    '設備表頭維持固定分組（$subsystemId）',
    ({ subsystemId, home, icon, status }) => {
      show({
        ...initial,
        equipment: [{ ...initial.equipment[0]!, subsystemId }],
      });
      const basics = within(
        screen.getByRole('group', { name: '設備基本資料' }),
      );
      const display = within(
        screen.getByRole('group', { name: '設備顯示與頁面' }),
      );

      expect(basics.getByRole('textbox', { name: '設備名稱' })).toBeTruthy();
      expect(basics.getByRole('combobox', { name: '子系統' })).toBeTruthy();
      expect(basics.getByRole('button', { name: '複製設備' })).toBeTruthy();
      expect(basics.getByRole('button', { name: '刪除設備' })).toBeTruthy();
      expect(
        Boolean(display.queryByRole('combobox', { name: '所在頁面' })),
      ).toBe(home);
      expect(display.getByText('設備頁面')).toBeTruthy();
      expect(
        Boolean(display.queryByRole('button', { name: /^設備圖示/ })),
      ).toBe(icon);
      expect(
        Boolean(display.queryByRole('combobox', { name: '狀態點位' })),
      ).toBe(status);
    },
  );

  it('改名與刪除設備，刪除後改選下一台', async () => {
    show();
    fireEvent.change(screen.getByLabelText('設備名稱'), {
      target: { value: 'AHU-02' },
    });
    expect(latest.equipment[0]?.name).toBe('AHU-02');
    fireEvent.click(button('刪除設備'));
    await answerConfirm(true);
    expect(latest.equipment.map((item) => item.id)).toEqual(['e2']);
    expect(latest.points).toEqual([]);
    expect(screen.getByDisplayValue('冰水主機')).toBeTruthy();
  });

  it('複製設備在視窗中填寫，不推動點位表', () => {
    show();
    fireEvent.click(button('複製設備'));
    expect(
      screen.getByRole('dialog').contains(screen.getByLabelText('位址位移')),
    ).toBe(true);
  });

  it('點選點位列開啟設定，關閉後收合；移除點位需確認', async () => {
    show();
    fireEvent.click(button('運轉'));
    expect(screen.getByText('編輯 運轉')).toBeTruthy();
    fireEvent.click(button('關閉點位設定，回到設備清單'));
    expect(screen.queryByText('編輯 運轉')).toBeNull();
    fireEvent.click(button('移除點位 運轉'));
    await answerConfirm(false);
    expect(latest.points).toHaveLength(1);
    fireEvent.click(button('移除點位 運轉'));
    await answerConfirm(true);
    expect(latest.points).toEqual([]);
  });

  it('綁定點位時開啟位址挑選', () => {
    show();
    fireEvent.click(button('＋ 綁定點位'));
    expect(screen.getByText('為「AHU-01」綁定點位：選擇通訊位址')).toBeTruthy();
    expect(button('＋ 綁定點位').hasAttribute('disabled')).toBe(true);
  });

  it('照明功能格：綁定位址建立點位，清空時移除', async () => {
    show({
      ...initial,
      equipment: [
        { id: 'e1', name: '大廳燈', subsystemId: 'lighting', pageId: '' },
      ],
      points: [],
    });
    fireEvent.click(screen.getAllByRole('button', { name: '綁定位址' })[0]!);
    fireEvent.click(button('挑選 a2'));
    expect(latest.points.map((item) => item.addressId)).toEqual(['a2']);
    expect(screen.queryByText('挑選 a2')).toBeNull();
    fireEvent.click(button(/^清空/));
    await answerConfirm(true);
    expect(latest.points).toEqual([]);
  });

  it('表計項目可取消顯示', () => {
    show({
      ...initial,
      equipment: [
        { id: 'e1', name: '總電表', subsystemId: 'energy', pageId: '' },
      ],
      points: [],
    });
    const check = screen.getAllByRole<HTMLInputElement>('checkbox', {
      name: /^顯示/,
    })[0]!;
    expect(check.checked).toBe(true);
    fireEvent.click(check);
    expect(check.checked).toBe(false);
    expect(screen.getByText('不顯示')).toBeTruthy();
  });

  it('他人編輯中：修改不送出', () => {
    claim = { status: 'blocked', holder: 'wang' };
    show();
    fireEvent.change(screen.getByLabelText('設備名稱'), {
      target: { value: 'X' },
    });
    expect(latest).toBe(initial);
  });
});
