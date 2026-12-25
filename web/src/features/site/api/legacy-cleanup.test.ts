import { describe, expect, it, vi } from 'vitest';
import { clearLegacySiteData } from './legacy-cleanup';

function memory(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    get length() {
      return data.size;
    },
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
  };
}

describe('clearLegacySiteData', () => {
  it('清除預覽版的案場資料，保留其他偏好', () => {
    const storage = memory({
      'scada-preview-site-floors': '[]',
      'scada-preview-subsystem-floors': '{}',
      'scada-preview-subsystem-order': '[]',
      'scada-preview-subsystem-parking': 'enabled',
      'scada-preview-auto-jump': 'on',
    });
    const deleteDatabase = vi.fn();
    clearLegacySiteData(storage, { deleteDatabase } as never);
    expect([...storage.data.keys()]).toEqual(['scada-preview-auto-jump']);
    expect(deleteDatabase).toHaveBeenCalledWith('scada-preview');
  });
});
