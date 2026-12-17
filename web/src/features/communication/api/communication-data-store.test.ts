import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loadCommunicationData,
  saveBacnetData,
} from './communication-data-store';
import { applyModbusState } from './communication-store';

describe('通訊資料：Modbus 取自伺服器，BACnet 存在瀏覽器', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    applyModbusState({ connections: [], modules: [], addresses: [] });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const modbus = {
    connections: [],
    modules: [
      { id: 'm', connectionId: 'c', name: 'IO-1', unitId: 1, online: true },
    ],
    addresses: [
      { id: 'a', moduleId: 'm', area: 'coil' as const, offset: 0, note: '' },
    ],
  };
  const bacnet = {
    modules: [
      {
        id: 'b',
        protocol: 'bacnetIp' as const,
        name: '冰水主機',
        host: '10.0.0.5',
        port: 47808,
        online: true,
      },
    ],
    addresses: [
      {
        id: 'o',
        moduleId: 'b',
        area: 'analogInput' as const,
        offset: 1,
        note: '',
      },
    ],
  };

  it('尚無任何資料時為空白，不再預設示範資料', () => {
    expect(loadCommunicationData()).toEqual({ modules: [], addresses: [] });
  });

  it('合併伺服器的 Modbus 資料與瀏覽器的 BACnet 資料', () => {
    applyModbusState(modbus);
    saveBacnetData(bacnet);
    const data = loadCommunicationData();
    expect(data.modules.map(({ id }) => id)).toEqual(['m', 'b']);
    expect(data.addresses.map(({ id }) => id)).toEqual(['a', 'o']);
  });

  it('只保存 BACnet 的部分，Modbus 資料不寫入瀏覽器', () => {
    saveBacnetData({
      modules: [...modbus.modules, ...bacnet.modules],
      addresses: [...modbus.addresses, ...bacnet.addresses],
    });
    expect(JSON.parse(store.get('scada-preview-bacnet-v1') ?? '{}')).toEqual(
      bacnet,
    );
  });

  it('資料損壞時視為沒有 BACnet 資料', () => {
    store.set('scada-preview-bacnet-v1', '{bad');
    expect(loadCommunicationData()).toEqual({ modules: [], addresses: [] });
  });
});
