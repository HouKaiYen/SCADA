import {
  faultText,
  formatRef,
  hex4,
  type Area,
  type SegmentReading,
} from '@/features/communication';

/** 沒有即時讀值時的範例值（float32 的 12.5）。 */
export const sampleTexts = ['0x4148', '0x0000', '0x0000', '0x0000'] as const;

/** 手動修改過的讀值欄位，以欄位序號為鍵。 */
export type ManualRegisters = Readonly<Record<number, string>>;

export type RegisterField = {
  readonly text: string;
  /** 目前有現場值可帶入 */
  readonly live: boolean;
  /** 沒有讀值的原因，例如「40010 未建立」 */
  readonly reason?: string;
};

/** 4 個讀值欄位的內容：手動輸入優先，其次即時讀值，最後為範例值。 */
export function registerFields(
  area: Area,
  start: number,
  readings: readonly SegmentReading[] | undefined,
  manual: ManualRegisters,
): RegisterField[] {
  return sampleTexts.map((sample, index) => {
    const offset = start + index;
    const reading = readings?.find((item) => item.offset === offset)?.reading;
    const value = reading && 'value' in reading ? reading.value : undefined;
    return {
      text: manual[index] ?? (value === undefined ? sample : hex4(value)),
      live: value !== undefined,
      ...(reading &&
        'fault' in reading && {
          reason: `${formatRef(area, offset)} ${faultText(reading.fault)}`,
        }),
    };
  });
}

/** 「帶入即時讀值」：有現場值的欄位放棄手動輸入，其餘保留。 */
export function restoreLive(
  manual: ManualRegisters,
  fields: readonly RegisterField[],
): ManualRegisters {
  return Object.fromEntries(
    Object.entries(manual).filter(([index]) => !fields[Number(index)]?.live),
  );
}

/** 有任何讀值時回傳最新讀取時間；全部沒有時回傳原因（未建立以外的原因優先）。 */
export function liveState(
  readings: readonly SegmentReading[],
): { readonly readAt: number } | { readonly unavailable: string } {
  const read = readings.filter((item) => 'value' in item.reading);
  if (read.length > 0)
    return { readAt: Math.max(...read.map((item) => item.at)) };
  const faults = readings.flatMap((item) =>
    'fault' in item.reading ? [item.reading.fault] : [],
  );
  const fault = faults.find((item) => item.kind !== 'notCreated') ?? faults[0];
  return { unavailable: fault ? faultText(fault) : '沒有資料' };
}
