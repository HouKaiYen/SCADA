import { describe, expect, it } from 'vitest';
import {
  defaultSiteConfig,
  loadSiteConfig,
  saveSiteConfig,
  sitePagesKey,
  subsystemPagesKey,
  type KeyValueStorage,
} from './site-config-store';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

const subsystemIds = ['parking', 'lighting'];

describe('defaultSiteConfig', () => {
  it('案場樓層為 3F 到 12F，id 等於名稱，所有子系統配置全部樓層', () => {
    const config = defaultSiteConfig(subsystemIds);
    expect(config.pages.map((item) => item.name)).toEqual(
      Array.from({ length: 10 }, (_, index) => `${index + 3}F`),
    );
    expect(config.pages.every((item) => item.id === item.name)).toBe(true);
    expect(config.subsystemPages.parking).toEqual(
      config.pages.map((item) => item.id),
    );
  });

  it('預設樓層 id 與既有的圖控位置鍵相容', () => {
    const fifth = defaultSiteConfig(subsystemIds).pages[2];
    expect(`scada-preview-position-hvac-${fifth.id}`).toBe(
      'scada-preview-position-hvac-5F',
    );
  });
});

describe('loadSiteConfig', () => {
  it('沒有儲存資料時使用預設值', () => {
    expect(loadSiteConfig(subsystemIds, memoryStorage())).toEqual(
      defaultSiteConfig(subsystemIds),
    );
  });

  it('儲存後可讀回相同設定', () => {
    const storage = memoryStorage();
    const config = {
      pages: [
        { id: 'b1', name: 'B1' },
        { id: 'f1', name: '1F' },
      ],
      subsystemPages: { parking: ['b1'], lighting: ['b1', 'f1'] },
    };
    saveSiteConfig(config, storage);
    expect(loadSiteConfig(subsystemIds, storage)).toEqual(config);
  });

  it('資料損壞時回到預設值', () => {
    for (const value of ['{', '[]', '[{"id":1}]', '[{"id":"a","name":""}]']) {
      const storage = memoryStorage({ [sitePagesKey]: value });
      expect(loadSiteConfig(subsystemIds, storage)).toEqual(
        defaultSiteConfig(subsystemIds),
      );
    }
  });

  it('子系統樓層略過不存在的樓層，缺少的子系統配置全部樓層', () => {
    const storage = memoryStorage({
      [sitePagesKey]: JSON.stringify([
        { id: 'b1', name: 'B1' },
        { id: 'f1', name: '1F' },
      ]),
      [subsystemPagesKey]: JSON.stringify({ parking: ['f1', 'gone', 'b1'] }),
    });
    expect(loadSiteConfig(subsystemIds, storage).subsystemPages).toEqual({
      parking: ['b1', 'f1'],
      lighting: ['b1', 'f1'],
    });
  });

  it('能源管理沒有平面圖頁面，預設與讀取時都不配置頁面', () => {
    const ids = [...subsystemIds, 'energy'];
    expect(defaultSiteConfig(ids).subsystemPages.energy).toEqual([]);
    const storage = memoryStorage({
      [sitePagesKey]: JSON.stringify([{ id: 'b1', name: 'B1' }]),
      [subsystemPagesKey]: JSON.stringify({ energy: ['b1'] }),
    });
    expect(loadSiteConfig(ids, storage).subsystemPages.energy).toEqual([]);
  });
});
