import {
  objectTypes,
  areaNames,
  formats,
  type Area,
} from '@/features/communication';
import {
  templateProblems,
  type DeviceTemplate,
  type TemplatePoint,
} from './device-template';
import { meterItems } from '@/features/equipment';
import { fromSettingsBody, toSettingsBody } from './template-settings';

/** 型號範本檔：一個型號一個 JSON 檔，可在各案場匯入；不含案場的 id、IP 與頁面。 */
const fileFormat = 'scada-device-template';
const fileVersion = 1;

export function toTemplateFile(template: DeviceTemplate): string {
  // 識別碼與修訂號只在這套系統有意義，不寫入檔案
  return JSON.stringify(
    {
      format: fileFormat,
      version: fileVersion,
      ...template,
      points: template.points.map(({ settings, ...point }) => ({
        ...point,
        ...(settings && { settings: toSettingsBody(settings) }),
      })),
      id: undefined,
      revision: undefined,
    },
    null,
    2,
  );
}

export const templateFileName = (template: DeviceTemplate) =>
  `${template.name.trim().replace(/[\\/:*?"<>|]+/g, '_') || '型號範本'}.json`;

export type TemplateFileResult =
  | { readonly ok: true; readonly template: DeviceTemplate }
  | { readonly ok: false; readonly problems: readonly string[] };

const modbusAreas = new Set<string>(Object.keys(areaNames));
const bacnetAreas = new Set<string>(objectTypes.map((item) => item.area));
const meterKeys = new Set<string>(
  Object.values(meterItems).flatMap((items) => items.map((item) => item.key)),
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** 讀取範本檔：檢查格式、版本與各欄位，再套用範本檢查；問題全部列出。 */
export function parseTemplateFile(
  text: string,
  createId: () => string,
): TemplateFileResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, problems: ['不是 JSON 檔'] };
  }
  if (!isRecord(value) || value.format !== fileFormat)
    return { ok: false, problems: ['不是型號範本檔'] };
  if (value.version !== fileVersion)
    return {
      ok: false,
      problems: [`範本檔版本 ${String(value.version)} 不支援，請更新系統`],
    };

  const problems: string[] = [];
  const stringField = (key: string) => {
    const field = value[key];
    if (typeof field === 'string') return field;
    problems.push(`缺少「${key}」`);
    return '';
  };
  const numberField = (key: string) => {
    const field = value[key];
    if (typeof field === 'number') return field;
    problems.push(`「${key}」須為數字`);
    return Number.NaN;
  };
  const name = stringField('name');
  const subsystemId = stringField('subsystemId');
  const protocol = value.protocol;
  if (protocol !== 'modbus' && protocol !== 'bacnet')
    problems.push('協定須為 modbus 或 bacnet');
  const meterKind = value.meterKind;
  if (
    meterKind !== undefined &&
    meterKind !== 'electric' &&
    meterKind !== 'water'
  )
    problems.push('表類型須為 electric 或 water');
  const loops = numberField('loops');
  const loopStride = numberField('loopStride');
  const registerBlock = numberField('registerBlock');
  const coilBlock = numberField('coilBlock');
  const areas = protocol === 'bacnet' ? bacnetAreas : modbusAreas;
  const rawPoints = Array.isArray(value.points) ? value.points : [];
  if (!Array.isArray(value.points)) problems.push('缺少點位表');
  const points: TemplatePoint[] = rawPoints.flatMap(
    (raw: unknown, index: number) => {
      const at = `第 ${index + 1} 點`;
      if (!isRecord(raw)) {
        problems.push(`${at}格式不正確`);
        return [];
      }
      if (typeof raw.name !== 'string') problems.push(`${at}缺少名稱`);
      if (typeof raw.area !== 'string' || !areas.has(raw.area))
        problems.push(`${at}區段「${String(raw.area)}」不正確`);
      if (typeof raw.offset !== 'number') problems.push(`${at}位址須為數字`);
      if (
        raw.format !== undefined &&
        !formats.includes(raw.format as (typeof formats)[number])
      )
        problems.push(`${at}型別「${String(raw.format)}」不正確`);
      if (raw.meterItem !== undefined && !meterKeys.has(String(raw.meterItem)))
        problems.push(`${at}量測項目「${String(raw.meterItem)}」不正確`);
      const settings = fromSettingsBody(raw.settings);
      if (raw.settings !== undefined && !settings)
        problems.push(`${at}其他設定不正確`);
      return [
        {
          name: typeof raw.name === 'string' ? raw.name : '',
          area: raw.area as Area,
          offset: typeof raw.offset === 'number' ? raw.offset : Number.NaN,
          ...(raw.format !== undefined && {
            format: raw.format as TemplatePoint['format'],
          }),
          ...(typeof raw.lowWordFirst === 'boolean' && {
            lowWordFirst: raw.lowWordFirst,
          }),
          ...(typeof raw.swapBytes === 'boolean' && {
            swapBytes: raw.swapBytes,
          }),
          ...(typeof raw.decimals === 'number' && { decimals: raw.decimals }),
          unit: typeof raw.unit === 'string' ? raw.unit : '',
          ...(raw.meterItem !== undefined && {
            meterItem: raw.meterItem as TemplatePoint['meterItem'],
          }),
          ...(raw.writable === true && { writable: true }),
          ...(settings && { settings }),
        },
      ];
    },
  );

  const template: DeviceTemplate = {
    id: createId(),
    name,
    protocol: protocol === 'bacnet' ? 'bacnet' : 'modbus',
    subsystemId,
    ...(meterKind !== undefined && {
      meterKind: meterKind as DeviceTemplate['meterKind'],
    }),
    loops,
    loopStride,
    registerBlock,
    coilBlock,
    points,
  };
  problems.push(...templateProblems(template));
  return problems.length ? { ok: false, problems } : { ok: true, template };
}

/** 下載設定檔：一個型號一個 JSON 檔，可在任何案場匯入。 */
export function downloadTemplate(template: DeviceTemplate) {
  const url = URL.createObjectURL(
    new Blob([toTemplateFile(template)], { type: 'application/json' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = templateFileName(template);
  link.click();
  URL.revokeObjectURL(url);
}
