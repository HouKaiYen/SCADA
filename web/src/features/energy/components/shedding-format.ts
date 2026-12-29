import type { DemandEvent } from '../api/demand-shedding';

export const clock = (time: number) =>
  new Date(time).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
export const dateClock = (time: number) => {
  const date = new Date(time);
  return `${date.getMonth() + 1}/${date.getDate()} ${clock(time)}`;
};
export const kw = (value: number | null) =>
  value === null
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: 1 });
export const directions = {
  shed: '卸載',
  restore: '復歸',
  end: '結束',
} as const;
export const titleOf = ({ direction, stage }: DemandEvent) =>
  `${directions[direction]}第 ${stage} 階段`;
