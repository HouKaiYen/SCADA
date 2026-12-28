import { expect, it } from 'vitest';
import { applyDeviceImport } from './device-import-apply';
import { planDeviceImport } from './device-import-plan';
import type { TemplatePoint } from './device-template';
import { parseTemplateFile, toTemplateFile } from './device-template-file';

it('設定檔的低字組在前與位元組交換帶到檔案與建立的點位；16 位元不套用低字組在前', () => {
  const point = (
    name: string,
    offset: number,
    format: TemplatePoint['format'],
  ): TemplatePoint => ({
    name,
    area: 'holdingRegister',
    offset,
    format,
    lowWordFirst: true,
    swapBytes: true,
    unit: '',
  });
  const parsed = parseTemplateFile(
    toTemplateFile({
      id: 't',
      name: '電表',
      protocol: 'modbus',
      subsystemId: 'energy',
      loops: 1,
      loopStride: 0,
      registerBlock: 64,
      coilBlock: 512,
      points: [point('電量', 0, 'uint32'), point('電壓', 2, 'uint16')],
    }),
    () => 't',
  );
  if (!parsed.ok) throw new Error(parsed.problems.join());
  const data = { modules: [], addresses: [], equipment: [], points: [] };
  const [plan] = planDeviceImport(
    [
      {
        line: 1,
        template: parsed.template,
        host: '192.168.1.5',
        port: 502,
        unitId: 1,
        loops: [1],
        name: '電表',
        floor: '',
      },
    ],
    [],
    data,
    {
      isEnabled: () => true,
      subsystemName: () => '能源管理',
      homePagesOf: () => [],
    },
  );
  const { points } = applyDeviceImport([plan!], [], data, () =>
    crypto.randomUUID(),
  ).data;
  expect(points.map(({ decode }) => decode)).toMatchObject([
    { lowWordFirst: true, swapBytes: true },
    { lowWordFirst: false, swapBytes: true },
  ]);
});
