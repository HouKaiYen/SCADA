import type { Equipment, Point } from '@/features/equipment';

/** 點位處於指定狀態時計入累計；位元點位成立為 1，多狀態點位為代碼。 */
export type Signal = { readonly pointId: string; readonly value: string };
export type SignalOption = Signal & { readonly label: string };

export type ReliabilityBinding = {
  readonly run?: Signal;
  readonly overload?: Signal;
};
/** 以設備 id 對應；未列出的設備不納入可靠度分析 */
export type ReliabilityBindings = Readonly<Record<string, ReliabilityBinding>>;

export type Accumulated = {
  readonly runMinutes: number;
  readonly overloadMinutes: number;
  /** 只供查看，不影響可靠度 */
  readonly offlineMinutes: number;
};

export function reliabilityPercent({
  runMinutes,
  overloadMinutes,
}: Pick<Accumulated, 'runMinutes' | 'overloadMinutes'>) {
  const total = runMinutes + overloadMinutes;
  return total === 0 ? 100 : (runMinutes / total) * 100;
}

/** 時間分布：運轉、過載、離線各佔多少（分鐘），給圓餅與說明使用。 */
export const timeShares = ({
  runMinutes,
  overloadMinutes,
  offlineMinutes,
}: Accumulated) =>
  [
    { key: 'run', label: '運轉', minutes: runMinutes },
    { key: 'overload', label: '過載', minutes: overloadMinutes },
    { key: 'offline', label: '離線', minutes: offlineMinutes },
  ] as const;

/** 無條件捨去到小數一位，有過載的設備不會顯示成 100%。 */
export function formatPercent(percent: number) {
  return `${(Math.floor(percent * 10 + 1e-9) / 10).toFixed(1)}%`;
}

export function formatHours(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return `${hours.toLocaleString('en-US')} 小時 ${Math.floor(minutes % 60)} 分`;
}

function statesOf({ decode, onText }: Point) {
  switch (decode.kind) {
    case 'bit':
    case 'registerBit':
      return [{ code: '1', text: onText || '1' }];
    case 'codeMap':
    case 'bitField':
      return decode.codes;
    case 'bitCombo':
      return decode.states;
    default:
      return [];
  }
}

/** 設備可用來判斷運轉或過載的唯讀狀態點位。 */
export function signalOptions(
  equipmentId: string,
  points: readonly Point[],
): SignalOption[] {
  return points
    .filter((point) => point.equipmentId === equipmentId && !point.writable)
    .flatMap((point) =>
      statesOf(point).map(({ code, text }) => ({
        pointId: point.id,
        value: code,
        label: `${point.pointName}（${text || code}）`,
      })),
    );
}

const sameSignal = (a: Signal, b: Signal) =>
  a.pointId === b.pointId && a.value === b.value;

export function hasSignal(
  options: readonly SignalOption[],
  signal: Signal | undefined,
): signal is Signal {
  return (
    signal !== undefined && options.some((option) => sameSignal(option, signal))
  );
}

/** 加入設備時的初始選擇；一般故障不一定是過載，留給工程人員選。 */
export function suggestBinding(
  equipment: Equipment,
  points: readonly Point[],
): ReliabilityBinding {
  const bits = signalOptions(
    equipment.id,
    points.filter(({ decode }) => /^(bit|registerBit)$/.test(decode.kind)),
  );
  const pick = (match: (option: SignalOption) => boolean) => {
    const option = bits.find(match);
    return option && { pointId: option.pointId, value: option.value };
  };
  return {
    run: pick(({ pointId }) => pointId === equipment.runPointId),
    overload: pick(({ pointId }) =>
      /過載|跳脫/.test(
        points.find(({ id }) => id === pointId)?.pointName ?? '',
      ),
    ),
  };
}

export function bindingErrors(
  { run, overload }: ReliabilityBinding,
  options: readonly SignalOption[],
): { run?: string; overload?: string } {
  return {
    ...(!hasSignal(options, run) && { run: '請選擇運轉點位' }),
    ...(!hasSignal(options, overload)
      ? { overload: '請選擇過載點位' }
      : run && sameSignal(run, overload) && { overload: '不可與運轉點位相同' }),
  };
}
