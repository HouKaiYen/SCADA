import { type TemplatePoint, pointWords } from './device-template';
import {
  defaultAlarmText,
  type EquipmentData,
  type Equipment,
  type Point,
  equipmentIconFor,
  energySubsystem,
  multiStates,
  newPoint,
  siteInfo,
} from '@/features/equipment';
import {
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
import { templateDecode } from './template-decode';
import { shiftsSource, mapPlaces, parsePlace } from './template-settings';

/** 帶入的狀態文字、圖示、警報與歷史儲存；警報文字空白時依新設備產生。 */
function withSettings(
  point: Point,
  { settings }: TemplatePoint,
  pointIds: readonly string[],
  place: Parameters<typeof defaultAlarmText>[1],
): Point {
  if (!settings) return point;
  const { offText, onText, icon, pulse, history, alarm, feedback } = settings;
  const next: Point = {
    ...point,
    offText,
    onText,
    ...(icon && { icon }),
    ...(pulse && { pulse }),
    ...(history && { history }),
    ...(alarm && { alarm }),
    ...(feedback !== undefined &&
      pointIds[feedback] && { feedbackPointId: pointIds[feedback] }),
  };
  // 多狀態點位的警報文字由伺服器依各狀態產生
  return alarm && alarm.text === '' && !multiStates(next)
    ? { ...next, alarm: { ...alarm, text: defaultAlarmText(next, place) } }
    : next;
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
  pageName: (pageId: string) => string = (id) => siteInfo().pageName(id),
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
      const pointIds = item.points.map(() => createId());
      const run = item.points.findIndex(
        ({ template: point }) => point.settings?.run,
      );
      const equipment: Equipment = {
        id: createId(),
        ...(run >= 0 && { runPointId: pointIds[run] }),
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
      const place = {
        floor: pageName(plan.pageId),
        equipmentName: item.name,
      };
      for (const [
        index,
        { template: point, offset },
      ] of item.points.entries()) {
        const note = `${item.name} ${point.name}`;
        const start = addressId(module, point.area, offset, note);
        for (let word = 1; word < pointWords(point); word++)
          addressId(module, point.area, offset + word, '');
        const shift = offset - point.offset;
        const relatedId = (key: string, moved: number) => {
          const related = parsePlace(key)!;
          return addressId(module, related.area, related.offset + moved, '').id;
        };
        const decode = mapPlaces(
          templateDecode(point),
          (key) => relatedId(key, shift),
          (key, source) =>
            relatedId(
              key,
              shiftsSource(point.settings?.sourcesPerLoop, source) ? shift : 0,
            ),
        );
        points.push(
          withSettings(
            {
              ...newPoint(start, equipment.id, decode),
              id: pointIds[index]!,
              pointName: point.name,
              unit: point.unit,
              writable: point.writable === true && canWrite(point.area),
              ...(point.meterItem && { meterItem: point.meterItem }),
            },
            point,
            pointIds,
            place,
          ),
        );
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
