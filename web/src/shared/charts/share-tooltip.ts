import { escapeHtml, formatNumber } from './trend-data';

export type ShareTip = {
  readonly name: string;
  readonly value: number;
  readonly percent: number;
};

/** 圓餅圖提示框的內容；提示框是 HTML 字串，名稱來自使用者輸入，須跳脫。 */
export const shareTooltip = (
  { name, value, percent }: ShareTip,
  unit: string,
) =>
  `${escapeHtml(name)}<br/><b>${formatNumber(value, 1)}</b> ${escapeHtml(unit)}（${percent}%）`;
