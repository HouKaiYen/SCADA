import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadCommunicationData,
  saveCommunicationData,
} from './communication-data-store';

describe('通訊資料的預覽保存', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const data = {
    modules: [
      { id: 'm', connectionId: 'c', name: 'IO-1', unitId: 1, online: true },
    ],
    addresses: [
      {
        id: 'a',
        moduleId: 'm',
        area: 'coil' as const,
        offset: 0,
        note: '',
      },
    ],
  };

  it('儲存後讀回模組與位址', () => {
    saveCommunicationData(data);
    expect(loadCommunicationData()).toEqual(data);
  });

  it('尚未儲存或資料損壞時為 undefined，由呼叫端決定預設', () => {
    expect(loadCommunicationData()).toBeUndefined();
    store.set('scada-preview-communication-v1', '{bad');
    expect(loadCommunicationData()).toBeUndefined();
    store.set('scada-preview-communication-v1', '{"modules":[]}');
    expect(loadCommunicationData()).toBeUndefined();
  });
});
