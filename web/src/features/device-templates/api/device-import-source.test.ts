import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { createApiClient, ValidationError } from '@/shared/api';
import type { ModbusConnection } from '@/features/communication';
import { defaultNumber, type EquipmentData } from '@/features/equipment';
import { planDeviceImport, toImportRow } from '../model/device-import-plan';
import { type DeviceTemplate } from '../model/device-template';
import { importDevices } from './device-import-source';

const base = 'http://scada.test';
const client = createApiClient(base);
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const template: DeviceTemplate = {
  id: 'pm',
  name: '三迴路電表',
  protocol: 'modbus',
  subsystemId: 'energy',
  meterKind: 'electric',
  loops: 3,
  loopStride: 100,
  registerBlock: 32,
  coilBlock: 256,
  points: [
    {
      name: '功率',
      area: 'holdingRegister',
      offset: 1,
      format: 'float32',
      decimals: 1,
      unit: 'kW',
      meterItem: 'power',
    },
  ],
};

const data: EquipmentData = {
  modules: [],
  addresses: [],
  equipment: [],
  points: [],
};

function plan(connections: readonly ModbusConnection[]) {
  const checked = toImportRow(1, {
    template,
    host: '192.168.10.50',
    port: '502',
    unitId: '1',
    loops: '1,3',
    name: 'B1 電表-{n}',
    floor: '',
  });
  if (!('row' in checked)) throw new Error(checked.problems.join());
  return planDeviceImport([checked.row], connections, data, {
    isEnabled: () => true,
    subsystemName: () => '能源管理',
    homePagesOf: () => [],
  })[0]!;
}

function record(problems: unknown[], applyStatus = 200) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const summary = { connections: 1, modules: 1, equipment: 2, points: 2 };
  server.use(
    http.all(base + '/api/*', async ({ request }) => {
      calls.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.json(),
      });
      if (request.method === 'POST')
        return HttpResponse.json(
          { id: 'i1', status: 'preview', problems, summary },
          { status: 201 },
        );
      return applyStatus === 200
        ? HttpResponse.json({
            id: 'i1',
            status: 'applied',
            summary,
            moduleId: 'm1',
          })
        : HttpResponse.json(
            { errors: { 'equipment[0].name': ['名稱已被使用'] } },
            { status: applyStatus },
          );
    }),
  );
  return { calls, summary };
}

it('展開後的內容先預覽再套用', async () => {
  const { calls, summary } = record([]);

  await expect(importDevices(plan([]), [], data, client)).resolves.toEqual({
    ...summary,
    moduleId: 'm1',
  });

  expect(calls.map(({ method, path }) => `${method} ${path}`)).toEqual([
    'POST /api/acquisition/device-imports',
    'PATCH /api/acquisition/device-imports/i1',
  ]);
  expect(calls[1]!.body).toEqual({ status: 'applied' });
  expect(calls[0]!.body).toMatchObject({
    connection: { host: '192.168.10.50', port: 502 },
    module: {
      unitId: 1,
      name: '三迴路電表 #1',
      templateName: '三迴路電表',
    },
    registerBlock: 32,
    coilBlock: 256,
    equipment: [
      {
        name: 'B1 電表-1',
        subsystemId: 'energy',
        pageId: null,
        meter: { kind: 'electric' },
        points: [
          {
            area: 'holdingRegister',
            offset: 1,
            meterItem: 'power',
            settings: {
              name: '功率',
              unit: 'kW',
              decode: {
                mode: 'registers',
                format: 'float32',
                decimalPlaces: 1,
              },
            },
          },
        ],
      },
      { name: 'B1 電表-3', points: [{ offset: 201 }] },
    ],
  });
});

it('預覽有問題時一次列出且不套用', async () => {
  const { calls } = record([
    { path: 'equipment[0].name', message: '名稱已被使用' },
    { path: 'equipment[1].name', message: '名稱太長' },
  ]);

  await expect(importDevices(plan([]), [], data, client)).rejects.toMatchObject(
    { message: '名稱已被使用；名稱太長' },
  );
  expect(calls).toHaveLength(1);
});

it('套用被拒時回傳伺服器的原因', async () => {
  record([], 400);

  await expect(
    importDevices(plan([]), [], data, client),
  ).rejects.toBeInstanceOf(ValidationError);
});

const bacnetTemplate: DeviceTemplate = {
  ...template,
  protocol: 'bacnet',
  loops: 2,
  loopStride: 10,
  points: [
    {
      name: '功率',
      area: 'analogInput',
      offset: 1,
      unit: 'kW',
      meterItem: 'power',
    },
  ],
};

function bacnetPlan(existing: EquipmentData) {
  const checked = toImportRow(1, {
    template: bacnetTemplate,
    host: '192.168.10.60',
    port: '47808',
    unitId: '',
    loops: '',
    name: 'B1 電表-{n}',
    floor: '',
  });
  if (!('row' in checked)) throw new Error(checked.problems.join());
  return planDeviceImport([checked.row], [], existing, {
    isEnabled: () => true,
    subsystemName: () => '能源管理',
    homePagesOf: () => [],
  })[0]!;
}

it('BACnet 型號送出新設備與物件類型、編號', async () => {
  const { calls } = record([]);

  await importDevices(bacnetPlan(data), [], data, client);

  const body = calls[0]!.body as Record<string, unknown>;
  expect(body.bacnet).toEqual({
    host: '192.168.10.60',
    port: 47808,
    name: '三迴路電表 192.168.10.60',
  });
  expect(body).not.toHaveProperty('connection');
  expect(body).not.toHaveProperty('module');
  expect(body.equipment).toMatchObject([
    {
      meter: { kind: 'electric' },
      points: [
        {
          area: 'analogInput',
          offset: 1,
          settings: { decode: { mode: 'analog', decimalPlaces: 1 } },
        },
      ],
    },
    { points: [{ area: 'analogInput', offset: 11 }] },
  ]);
});

it('BACnet 設備已存在時沿用', async () => {
  const { calls } = record([]);
  const existing: EquipmentData = {
    ...data,
    modules: [
      {
        id: 'b1',
        protocol: 'bacnetIp',
        name: '電表',
        host: '192.168.10.60',
        port: 47808,
        online: true,
      },
    ],
  };

  await importDevices(bacnetPlan(existing), [], existing, client);

  expect((calls[0]!.body as Record<string, unknown>).bacnet).toEqual({
    id: 'b1',
  });
});

it('帶上運轉狀態點位與另外用到的位址', async () => {
  const { calls } = record([]);
  const base = plan([]);
  const [first] = base.equipment;
  const source = {
    ...first!.points[0]!.template,
    settings: {
      decode: {
        ...defaultNumber,
        decimalsSource: 'holdingRegister:90',
      },
      offText: '',
      onText: '',
      run: true as const,
    },
  };
  await importDevices(
    {
      ...base,
      equipment: [
        {
          ...first!,
          points: [{ ...first!.points[0]!, template: source }],
        },
      ],
    },
    [],
    data,
    client,
  );
  const sent = calls[0]!.body as {
    equipment: {
      runPointId: string;
      points: {
        settings: { id: string; decode: { decimalPlacesSourceId: string } };
        related: { id: string }[];
      }[];
    }[];
  };
  const [{ runPointId, points }] = sent.equipment as [
    (typeof sent.equipment)[0],
  ];
  expect(runPointId).toBe(points[0]!.settings.id);
  expect(points[0]!.related).toEqual([
    {
      id: points[0]!.settings.decode.decimalPlacesSourceId,
      area: 'holdingRegister',
      offset: 90,
    },
  ]);
});
