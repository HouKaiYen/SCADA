import { useState } from 'react';
import { allMessages } from '@/shared/api';
import type { ModbusConnection } from '@/features/communication';
import { siteInfo, type EquipmentData } from '@/features/equipment';
import { importDevices } from '../api/device-import-source';
import {
  defaultEquipmentName,
  planDeviceImport,
  toImportRow,
} from '../model/device-import-plan';
import {
  readRequests,
  templateAddresses,
  type DeviceTemplate,
} from '../model/device-template';
import { parseTemplateFile } from '../model/device-template-file';

export const newTarget = 'new';

/** 匯入設備的表單狀態：讀設定檔、預覽要建立的內容並送出。 */
export function useDeviceImport(
  connections: readonly ModbusConnection[],
  data: EquipmentData,
  onImported: (message: string) => void,
) {
  const site = siteInfo();
  const [file, setFile] = useState<{
    /** 從電腦選的檔名；內建設定檔沒有 */
    name?: string;
    template?: DeviceTemplate;
    problems: readonly string[];
  }>();
  const template = file?.template;
  const bacnet = template?.protocol === 'bacnet';
  const [target, setTarget] = useState(connections[0]?.id ?? newTarget);
  const [host, setHost] = useState('');
  const [port, setPort] = useState('502');
  const [unitId, setUnitId] = useState('1');
  const [loops, setLoops] = useState('');
  const [name, setName] = useState('');
  const [pageId, setFloorId] = useState('');
  const pages = template ? site.homePagesOf(template.subsystemId) : [];
  // 伺服器拒絕的原因；改了任何欄位就清掉
  const [rejected, setRejected] = useState<readonly string[]>([]);
  const [sending, setSending] = useState(false);

  async function readFile(picked: File) {
    const parsed = parseTemplateFile(await picked.text(), () =>
      crypto.randomUUID(),
    );
    if (!parsed.ok) {
      setFile({ name: picked.name, problems: parsed.problems });
      return;
    }
    choose(parsed.template, picked.name);
  }

  function choose(next: DeviceTemplate, fileName?: string) {
    setFile({ name: fileName, template: next, problems: [] });
    setName(defaultEquipmentName(next));
    setLoops('');
    setFloorId('');
    if (next.protocol === 'bacnet') {
      setTarget(newTarget);
      setPort('47808');
    } else if (port === '47808') setPort('502');
  }

  const connection = connections.find((item) => item.id === target);
  const fields = {
    template,
    host: bacnet
      ? host
      : connection
        ? connection.transport === 'tcp'
          ? connection.host
          : connection.serialPort
        : host,
    port:
      bacnet || !connection
        ? port
        : connection.transport === 'tcp'
          ? String(connection.port)
          : '',
    unitId: bacnet ? '' : unitId,
    loops,
    name,
    floor: pageId,
  };
  const checked = toImportRow(1, fields);
  const plan =
    'row' in checked
      ? planDeviceImport([checked.row], connections, data, site)[0]
      : undefined;
  const problems = [
    ...(file?.problems ?? []),
    ...('problems' in checked ? checked.problems : (plan?.problems ?? [])),
  ];
  const requests =
    plan &&
    readRequests(
      templateAddresses(plan.row.template, plan.row.loops),
      plan.row.template,
    );

  async function submit() {
    if (!plan || problems.length > 0 || sending) return;
    setSending(true);
    setRejected([]);
    try {
      const summary = await importDevices(plan, connections, data);
      onImported(
        `已匯入「${plan.row.template.name}」：${summary.equipment} 台設備、${summary.points} 個點位` +
          (summary.connections ? `，新增連線 ${plan.row.host}` : '') +
          (bacnet && summary.modules
            ? `，新增 BACnet 設備 ${plan.row.host}`
            : '') +
          `。${bacnet ? '物件' : '通訊位址'}已建立，設備可在 ③ 調整。`,
      );
    } catch (error) {
      setRejected(allMessages(error).map(({ message }) => message));
      setSending(false);
    }
  }

  return {
    file,
    template,
    bacnet,
    target,
    setTarget,
    host,
    setHost,
    port,
    setPort,
    unitId,
    setUnitId,
    loops,
    setLoops,
    name,
    setName,
    pageId,
    setFloorId,
    pages,
    rejected,
    setRejected,
    sending,
    readFile,
    choose,
    plan,
    problems,
    requests,
    submit,
  };
}

export type DeviceImportForm = ReturnType<typeof useDeviceImport>;
