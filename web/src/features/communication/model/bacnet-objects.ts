/** BACnet 物件類型；二進位為開關、類比為數值、多狀態為代碼。 */
export type BacnetArea =
  | 'binaryInput'
  | 'binaryOutput'
  | 'binaryValue'
  | 'analogInput'
  | 'analogOutput'
  | 'analogValue'
  | 'multiStateInput'
  | 'multiStateOutput'
  | 'multiStateValue';

type ObjectType = {
  readonly area: BacnetArea;
  readonly code: string;
  readonly name: string;
  /** 給不熟悉 BACnet 的工程人員看的用途與例子 */
  readonly usage: string;
  readonly writable: boolean;
};

export const objectTypes: readonly ObjectType[] = [
  {
    area: 'binaryInput',
    code: 'BI',
    name: '開關輸入',
    usage: '現場的開關狀態，例如運轉、故障',
    writable: false,
  },
  {
    area: 'binaryOutput',
    code: 'BO',
    name: '開關輸出',
    usage: '送到現場的開關命令，例如啟停',
    writable: true,
  },
  {
    area: 'binaryValue',
    code: 'BV',
    name: '開關值',
    usage: '控制器內部的開關，例如遠端致能',
    writable: true,
  },
  {
    area: 'analogInput',
    code: 'AI',
    name: '類比輸入',
    usage: '現場量測的數值，例如溫度、壓力',
    writable: false,
  },
  {
    area: 'analogOutput',
    code: 'AO',
    name: '類比輸出',
    usage: '送到現場的數值，例如閥門開度',
    writable: true,
  },
  {
    area: 'analogValue',
    code: 'AV',
    name: '類比值',
    usage: '控制器內部的數值，例如溫度設定',
    writable: true,
  },
  {
    area: 'multiStateInput',
    code: 'MSI',
    name: '多狀態輸入',
    usage: '現場回報的多種狀態，代碼自 1 起',
    writable: false,
  },
  {
    area: 'multiStateOutput',
    code: 'MSO',
    name: '多狀態輸出',
    usage: '送到現場的多段命令，例如風速低、中、高',
    writable: true,
  },
  {
    area: 'multiStateValue',
    code: 'MSV',
    name: '多狀態值',
    usage: '控制器內部的模式，例如冷氣、除濕、送風',
    writable: true,
  },
];

export const maxInstance = 4194302;

const byArea = new Map<string, ObjectType>(
  objectTypes.map((item) => [item.area, item]),
);

export const objectTypeOf = (area: string) => byArea.get(area);

export const isBacnetArea = (area: string): area is BacnetArea =>
  byArea.has(area);

/** 縮寫（AI、MSV、MV）與標準名稱（analog-input）對應的類型，只比對英文字母。 */
const byName = new Map(
  objectTypes.flatMap((item) => [
    [item.code.toLowerCase(), item.area] as const,
    [item.code.toLowerCase().replace('ms', 'm'), item.area] as const,
    [item.area.toLowerCase(), item.area] as const,
  ]),
);

/** 解析廠商點表常見的物件寫法：AI-3、AI3、AI:3、analog-input 3。 */
export function parseObject(
  text: string,
): { area: BacnetArea; offset: number } | undefined {
  const match = /^([a-z][a-z\s_-]*?)[\s:_-]*(\d+)$/i.exec(text.trim());
  if (!match) return undefined;
  const area = byName.get(match[1].toLowerCase().replace(/[^a-z]/g, ''));
  const offset = Number(match[2]);
  return area && offset <= maxInstance ? { area, offset } : undefined;
}
