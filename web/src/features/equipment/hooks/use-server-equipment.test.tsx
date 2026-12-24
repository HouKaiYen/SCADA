// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { equipmentQuery } from '../api/equipment-queries';
import { EquipmentGate } from '../components/EquipmentGate';
import { useServerEquipment } from './use-server-equipment';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const client = (loaded: boolean) => {
  const value = new QueryClient();
  if (loaded)
    value.setQueryData(equipmentQuery.queryKey, {
      equipment: [],
      points: [],
      revisions: {},
    });
  return value;
};
const wrapping = (value: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={value}>{children}</QueryClientProvider>;
  };
const fromScreens = (
  session: { canEngineer: boolean; viewOnly: boolean },
  loaded: boolean,
) =>
  renderHook(() => useServerEquipment(session), {
    wrapper: wrapping(client(loaded)),
  }).result.current;

describe('僅供查看時的設備來源', () => {
  it('沒有工程資料可讀時改由監控畫面快照取得', () => {
    expect(fromScreens({ canEngineer: true, viewOnly: true }, false)).toBe(
      true,
    );
    expect(fromScreens({ canEngineer: false, viewOnly: false }, false)).toBe(
      true,
    );
  });

  it('到期前已載入的工程資料沿用，不換掉正在看的畫面', () => {
    expect(fromScreens({ canEngineer: true, viewOnly: true }, true)).toBe(
      false,
    );
    expect(fromScreens({ canEngineer: true, viewOnly: false }, false)).toBe(
      false,
    );
  });

  it('唯讀的載入關卡不讀取工程資料，直接顯示內容', () => {
    const request = vi.spyOn(globalThis, 'fetch');
    render(
      <EquipmentGate passive>
        <p>監控畫面</p>
      </EquipmentGate>,
      { wrapper: wrapping(client(false)) },
    );

    expect(screen.getByText('監控畫面')).toBeTruthy();
    expect(request).not.toHaveBeenCalled();
  });
});
