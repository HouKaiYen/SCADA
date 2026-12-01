const number = new Intl.NumberFormat('zh-TW', {
  maximumFractionDigits: 6,
  useGrouping: false,
});
const percentage = new Intl.NumberFormat('zh-TW', {
  maximumFractionDigits: 2,
  useGrouping: false,
});

export function describeReliability(
  operatingSeconds: number,
  faultSeconds: number,
  percent: number,
) {
  return {
    operatingHours: number.format(operatingSeconds / 3600),
    faultHours: number.format(faultSeconds / 3600),
    operatingSeconds: number.format(operatingSeconds),
    faultSeconds: number.format(faultSeconds),
    percent: percentage.format(percent) + '%',
    noAccumulation: operatingSeconds + faultSeconds === 0,
  };
}

export function reliabilityState(state: string) {
  switch (state) {
    case 'operating':
      return '運轉';
    case 'stopped':
      return '正常停止';
    case 'fault':
      return '故障';
    case 'missing':
      return '缺資料';
    case 'faultAndMissing':
      return '故障且缺資料';
    default:
      return '未知';
  }
}
