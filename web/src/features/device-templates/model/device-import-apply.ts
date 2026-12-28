import { type TemplatePoint, pointWords } from './device-template';
import {
  type Decoding,
  bacnetDecode,
  defaultNumber,
  type EquipmentData,
  type Equipment,
  type Point,
  equipmentIconFor,
  energySubsystem,
  newPoint,
} from '@/features/equipment';
import {
  isBacnetArea,
  isBitArea,
  type ModbusConnection,
  type AddressSource,
  type Address,
  defaultTimeoutMs,
  defaultRetries,
  type Area,
  canWrite,
} from '@/features/communication';
import {
  moduleNameOf,
  type ImportPlan,
  type ConnectionTarget,
} from './device-import-plan';

function templateDecode(point: TemplatePoint): Decoding {
  if (isBacnetArea(point.area)) {
    const decode = bacnetDecode(point.area);
    return decode.kind === 'analog' && point.decimals !== undefined
      ? { ...decode, decimals: point.decimals }
      : decode;
  }
  if (isBitArea(point.area)) return { kind: 'bit' };
  return {
    ...defaultNumber,
    format: point.format ?? 'uint16',
    // 16 位元沒有字組順序
    lowWordFirst: pointWords(point) > 1 && point.lowWordFirst === true,
    swapBytes: point.swapBytes ?? false,
    decimals: point.decimals ?? 0,
  };
}

export type ImportResult = {
  readonly connections: ModbusConnection[];
  readonly data: EquipmentData;
  readonly summary: {
    readonly connections: number;
    readonly modules: number;
    readonly equipment: number;
    readonly points: number;
  };
};

/** 依預覽建立連線、模組、位址、設備與點位；呼叫前所有列須沒有問題。 */
export function applyDeviceImport(
  plans: readonly ImportPlan[],
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  createId: () => string,
): ImportResult {
  const nextConnections = [...connections];
  const modules: AddressSource[] = [...data.modules];
  const addresses: Address[] = [...data.addresses];
  const equipmentList: Equipment[] = [...data.equipment];
  const points: Point[] = [...data.points];
  const created = new Map<string, string>();
  const summary = { connections: 0, modules: 0, equipment: 0, points: 0 };

  const connectionId = (target: ConnectionTarget) => {
    if (target.kind === 'existing') return target.id;
    const key = `${target.host}|${target.port}`;
    const known = created.get(key);
    if (known) return known;
    const id = createId();
    nextConnections.push({
      id,
      transport: 'tcp',
      host: target.host,
      port: target.port,
      devices: [],
      timeoutMs: defaultTimeoutMs,
      retries: defaultRetries,
    });
    created.set(key, id);
    summary.connections++;
    return id;
  };

  const moduleId = (plan: ImportPlan) => {
    if (plan.module.kind === 'existing') return plan.module.id;
    const { row } = plan;
    const parent = plan.connection && connectionId(plan.connection);
    const key = parent
      ? `module|${parent}|${row.unitId}`
      : `bacnet|${row.host}|${row.port}`;
    const known = created.get(key);
    if (known) return known;
    const id = createId();
    modules.push(
      parent === undefined
        ? {
            id,
            protocol: 'bacnetIp',
            name: `${row.template.name} ${row.host}`,
            host: row.host,
            port: row.port,
            online: true,
          }
        : {
            id,
            connectionId: parent,
            name: moduleNameOf(row),
            unitId: row.unitId ?? 1,
            online: true,
          },
    );
    created.set(key, id);
    summary.modules++;
    return id;
  };

  const addressId = (
    module: string,
    area: Area,
    offset: number,
    note: string,
  ) => {
    const existing = addresses.find(
      (item) =>
        item.moduleId === module &&
        item.area === area &&
        item.offset === offset,
    );
    if (existing) return existing;
    const address = { id: createId(), moduleId: module, area, offset, note };
    addresses.push(address);
    return address;
  };

  for (const plan of plans) {
    const module = moduleId(plan);
    const { template } = plan.row;
    for (const item of plan.equipment) {
      const equipment: Equipment = {
        id: createId(),
        name: item.name,
        subsystemId: template.subsystemId,
        pageId: plan.pageId,
        icon: equipmentIconFor(template.subsystemId, template.meterKind),
        ...(template.subsystemId === energySubsystem && {
          meter: { kind: template.meterKind ?? 'electric', moduleId: module },
        }),
      };
      equipmentList.push(equipment);
      summary.equipment++;
      for (const { template: point, offset } of item.points) {
        const note = `${item.name} ${point.name}`;
        const start = addressId(module, point.area, offset, note);
        for (let word = 1; word < pointWords(point); word++)
          addressId(module, point.area, offset + word, '');
        points.push({
          ...newPoint(start, equipment.id, templateDecode(point)),
          id: createId(),
          pointName: point.name,
          unit: point.unit,
          writable: point.writable === true && canWrite(point.area),
          ...(point.meterItem && { meterItem: point.meterItem }),
        });
        summary.points++;
      }
    }
  }
  return {
    connections: nextConnections,
    data: { modules, addresses, equipment: equipmentList, points },
    summary,
  };
}
