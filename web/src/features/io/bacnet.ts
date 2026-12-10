import {
  maxInstance,
  objectTypeOf,
  parseObject,
  type BacnetArea,
} from './bacnet-objects';
import {
  isBitArea,
  maxBatch,
  type BacnetDevice,
  type Decode,
  type IoAddress,
} from './io';

type NewObject = Omit<IoAddress, 'id'>;

export const defaultBacnetPort = 47808;

/** 表單欄位以字串保存，儲存前驗證並轉換。 */
export type BacnetDraft = { name: string; host: string; port: string };

const isIpv4 = (text: string) => {
  const parts = text.split('.');
  return (
    parts.length === 4 &&
    parts.every(
      (part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255,
    )
  );
};

export function validateBacnetDevice(
  draft: BacnetDraft,
  existing: readonly BacnetDevice[],
  originalId?: string,
): Partial<BacnetDraft> {
  const errors: Partial<BacnetDraft> = {};
  const host = draft.host.trim();
  const port = Number(draft.port);
  if (draft.name.trim() === '') errors.name = '設備名稱不可空白';
  if (!isIpv4(host)) errors.host = 'IP 須為 192.168.20.31 這類格式';
  if (!/^\d+$/.test(draft.port.trim()) || port < 1 || port > 65535)
    errors.port = '連接埠須為 1–65535 的整數';
  if (errors.host || errors.port) return errors;
  const used = existing.find(
    (item) =>
      item.id !== originalId && item.host === host && item.port === port,
  );
  if (used) errors.host = `${host}:${port} 已被「${used.name}」使用`;
  return errors;
}

/** 依物件類型決定解碼方式；BACnet 的值已帶型別，不需設定資料型別。 */
export function bacnetDecode(area: BacnetArea): Decode {
  if (isBitArea(area)) return { kind: 'bit' };
  return area.startsWith('analog')
    ? { kind: 'analog', decimals: 1 }
    : { kind: 'codeMap', codes: [{ code: '1', text: '' }] };
}

/** 加入同一類型的一段物件編號。 */
export function generateObjects(
  moduleId: string,
  area: BacnetArea,
  from: string,
  to: string,
  note: string,
): { ok: true; addresses: NewObject[] } | { ok: false; error: string } {
  const code = objectTypeOf(area)?.code ?? '';
  const start = parseObject(`${code}-${from.trim()}`);
  const end = to.trim() === '' ? start : parseObject(`${code}-${to.trim()}`);
  if (!start || !end)
    return { ok: false, error: `物件編號須為 0–${maxInstance} 的整數` };
  if (end.offset < start.offset)
    return { ok: false, error: '結束編號不可小於起始編號' };
  const count = end.offset - start.offset + 1;
  if (count > maxBatch)
    return { ok: false, error: `單次最多 ${maxBatch} 個物件` };
  return {
    ok: true,
    addresses: Array.from({ length: count }, (_, index) => ({
      moduleId,
      area,
      offset: start.offset + index,
      note: count === 1 ? note.trim() : '',
    })),
  };
}

/** 解析 CSV 或自 Excel 貼上的點表：物件, 備註(選填)。第一列不含數字時視為標題略過。 */
export function parseObjectImport(moduleId: string, text: string) {
  const addresses: NewObject[] = [];
  const errors: { line: number; message: string }[] = [];
  text.split(/\r?\n/).forEach((raw, index) => {
    if (raw.trim() === '') return;
    const [cell = '', note = ''] = raw.split(/\t|,/).map((item) => item.trim());
    const object = parseObject(cell);
    if (object) addresses.push({ moduleId, ...object, note });
    else if (index !== 0 || /\d/.test(cell))
      errors.push({ line: index + 1, message: `物件「${cell}」不正確` });
  });
  return { addresses, errors };
}
