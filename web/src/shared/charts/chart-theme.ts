/**
 * 全站圖表共用的樣式參數；折線、長條、圓餅等圖表都從這裡取色與尺寸，
 * 確保風格一致。色票為已驗證的預設色票，依序指派、不循環。
 */
export const chartTheme = {
  surface: '#ffffff',
  /** 文字一律用文字色，不用資料色 */
  text: { primary: '#1f2d3d', secondary: '#50617a', muted: '#6b7a8f' },
  grid: '#e3e9f2',
  /** 中性色：離線、未知等不屬於類別的部分 */
  neutral: '#b6c2d1',
  axis: '#c9d3e0',
  /** 類別色（固定順序）：藍、橘、青、黃、洋紅、綠、紫、紅 */
  series: [
    '#2a78d6',
    '#eb6834',
    '#1baf7a',
    '#eda100',
    '#e87ba4',
    '#008300',
    '#6250d6',
    '#e34948',
  ],
  /** 折線 2px、面積 10% 淡色、長條最粗 24px 且資料端圓角 4px */
  lineWidth: 2,
  areaOpacity: 0.1,
  barMaxSize: 24,
  barRadius: 4,
  marker: 4,
  fontSize: 12,
} as const;

/** 第 index 個系列的顏色；超過 8 個應合併為「其他」或改用小多圖。 */
export const seriesColor = (index: number) =>
  chartTheme.series[Math.min(index, chartTheme.series.length - 1)];
