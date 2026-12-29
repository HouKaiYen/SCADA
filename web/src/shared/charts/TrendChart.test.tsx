// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TrendSeries } from './trend-types';
import { TrendChart } from './TrendChart';

// jsdom 沒有畫布：只看交給 ECharts 的設定
const chart = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('./echarts-setup', () => ({ echarts: { init: () => chart } }));

type Range = { min: number; max: number };
type Option = {
  xAxis: (Range & { axisLabel: { show: boolean; customValues?: number[] } })[];
  yAxis: (Range & { name?: string })[];
  series: {
    type: string;
    data: [number, number | null][];
    markLine?: unknown;
    markPoint?: unknown;
    areaStyle?: unknown;
  }[];
  tooltip: { formatter: (params: unknown) => string };
};

/** 最近一次整張建構的設定（不含只更新範圍的呼叫） */
const built = () =>
  chart.setOption.mock.calls
    .map(([option]) => option as Option)
    .filter((option) => option.series)
    .at(-1)!;
const ranges = () => chart.setOption.mock.calls.at(-1)![0] as Option;

const points = (values: (number | null)[]) =>
  values.map((value, index) => ({ time: (index + 1) * 1000, value }));

const power: TrendSeries = {
  id: 'p',
  label: '功率<甲>',
  unit: 'kW',
  colorIndex: 0,
  points: points([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]),
  references: [{ label: '契約', value: 120, colorIndex: 2 }],
  events: [
    { time: 2000, value: 20, label: '卸載', detail: 'A&B', colorIndex: 3 },
  ],
};
const usage: TrendSeries = {
  id: 'u',
  label: '用電量',
  unit: 'kWh',
  form: 'column',
  colorIndex: 1,
  points: points([1, null, 3, 4, 5, 6, 7, 8, 9, 10]),
};

const formatTime = (time: number) => `T${time}`;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: () => {},
    hasPointerCapture: () => false,
    releasePointerCapture: () => {},
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

function plot() {
  const element = screen.getByRole('img');
  element.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 600, height: 300 }) as DOMRect;
  return element;
}

const pointer = (
  element: Element,
  type: string,
  clientX: number,
  clientY: number,
) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX,
    clientY,
    button: 0,
  });
  fireEvent(element, event);
};

it('顯示圖例、表格與無障礙名稱', () => {
  render(<TrendChart series={[power, usage]} formatTime={formatTime} />);

  expect(screen.getByRole('list', { name: '圖例' }).textContent).toBe(
    '功率<甲>（kW）用電量（kWh）',
  );
  expect(screen.getByRole('img').getAttribute('aria-label')).toBe(
    '趨勢圖：功率<甲>、用電量，共 10 筆',
  );
  expect(screen.getByRole('row', { name: 'T2000 20.0 無資料' })).toBeTruthy();
  expect(screen.queryByText(/已暫停|即時/)).toBeNull();
});

it('單位不同分圖層，建立線與長條設定', () => {
  render(<TrendChart series={[power, usage]} formatTime={formatTime} />);

  const option = built();
  expect(option.xAxis.map((axis) => axis.axisLabel.show)).toEqual([
    false,
    true,
  ]);
  expect(option.yAxis.map((axis) => axis.name)).toEqual(['kW', 'kWh']);
  expect(option.xAxis[0]).toMatchObject({ min: 500, max: 10500 });
  expect(option.series.map((item) => item.type)).toEqual(['line', 'bar']);
  expect(option.series[0].markLine).toBeTruthy();
  expect(option.series[0].markPoint).toBeTruthy();
  expect(option.series[0].areaStyle).toBeTruthy();
});

it('指定連線時跨過沒有資料的區間', () => {
  render(
    <TrendChart
      series={[{ ...power, connect: true }]}
      formatTime={formatTime}
    />,
  );

  expect(built().series[0]).toMatchObject({
    connectNulls: true,
    showSymbol: false,
  });
});

it('時間標籤縮放後仍對齊資料間隔，折線逐點顯示圓點和提示', () => {
  const hour = 3_600_000;
  const start = Date.UTC(2026, 11, 25, 1);
  const meter = {
    ...power,
    markers: true,
    connect: true,
    points: points([10, null, 30, 40, 50, 60, 70, 80, 90, 100]).map(
      ({ value }, index) => ({ time: start + index * hour, value }),
    ),
  };
  render(
    <TrendChart series={[meter]} timeStep={hour} formatTime={formatTime} />,
  );

  const option = built();
  expect(option.xAxis[0].axisLabel.customValues).toEqual(
    [0, 2, 4, 6, 8].map((index) => start + index * hour),
  );
  expect(option.series[0]).toMatchObject({
    symbol: 'circle',
    showSymbol: true,
    showAllSymbol: true,
    connectNulls: true,
  });
  expect(option.series[0].data[1]).toEqual([start + hour, null]);
  expect(option.tooltip.formatter([{ value: [start, 10] }])).toContain(
    `<small>T${start}</small>`,
  );
  expect(option.tooltip.formatter([{ value: [start, 10] }])).toContain(
    '10.0 kW',
  );
  expect(option.tooltip.formatter([{ value: [start + hour, null] }])).toContain(
    '無資料',
  );

  const element = plot();
  for (let count = 0; count < 5; count += 1) {
    fireEvent.wheel(element, { clientX: 300, clientY: 100, deltaY: -100 });
  }
  const { min, max, axisLabel } = ranges().xAxis[0];
  const expected = meter.points
    .map(({ time }) => time)
    .filter((time) => time >= min && time <= max);
  expect(expected.length).toBeGreaterThan(1);
  expect(axisLabel.customValues).toEqual(expected);
});

it('提示框列出該時間的數值與事件並跳脫文字', () => {
  render(<TrendChart series={[power, usage]} formatTime={formatTime} />);

  const html = built().tooltip.formatter([{ value: [2000, 20] }]);
  expect(html).toContain('<small>T2000</small>');
  expect(html).toContain('<strong>20.0 kW</strong>');
  expect(html).toContain('功率&lt;甲&gt;');
  expect(html).toContain('<strong>無資料 </strong>');
  expect(html).toContain('<small>A&amp;B</small>');
  expect(built().tooltip.formatter([])).toBe('');
});

it('即時狀態顯示更新時間與暫停鈕', () => {
  const onTogglePause = vi.fn();
  render(
    <TrendChart
      series={[power]}
      formatTime={formatTime}
      live={{ updatedAt: 0, paused: true, onTogglePause }}
    />,
  );

  expect(screen.queryByRole('list', { name: '圖例' })).toBeNull();
  expect(screen.getByText(/已暫停/).textContent).toContain('08:00:00');
  fireEvent.click(screen.getByRole('button', { name: '繼續' }));
  expect(onTogglePause).toHaveBeenCalled();
});

it('滾輪縮放後回報自訂，按自動或雙擊還原', () => {
  const onCustomChange = vi.fn();
  render(
    <TrendChart
      series={[power]}
      formatTime={formatTime}
      onCustomChange={onCustomChange}
    />,
  );
  const element = plot();

  fireEvent.wheel(element, { clientX: 300, clientY: 100, deltaY: -100 });
  expect(onCustomChange).toHaveBeenLastCalledWith(true);
  const zoomed = ranges().xAxis[0];
  expect(zoomed.max - zoomed.min).toBeLessThan(10000);

  fireEvent.click(screen.getByRole('button', { name: '自動' }));
  expect(onCustomChange).toHaveBeenLastCalledWith(false);
  expect(ranges().xAxis[0]).toMatchObject({ min: 500, max: 10500 });

  const autoY = ranges().yAxis[0];
  fireEvent.wheel(element, { clientX: 20, clientY: 100, deltaY: -100 });
  expect(ranges().yAxis[0]).not.toEqual(autoY);
  fireEvent.dblClick(element, { clientX: 300, clientY: 100 });
  expect(ranges().yAxis[0]).toEqual(autoY);
});

it('拖曳繪圖區平移時間與數值，拖曳軸區只縮放該軸', () => {
  render(<TrendChart series={[power]} formatTime={formatTime} />);
  const element = plot();
  const auto = built();

  pointer(element, 'pointerdown', 300, 100);
  expect(element.style.cursor).toBe('grabbing');
  pointer(element, 'pointermove', 400, 150);
  pointer(element, 'pointerup', 400, 150);
  expect(ranges().xAxis[0].min).toBeLessThan(auto.xAxis[0].min);
  expect(ranges().yAxis[0].max).toBeGreaterThan(auto.yAxis[0].max);

  fireEvent.click(screen.getByRole('button', { name: '自動' }));
  pointer(element, 'pointerdown', 20, 100);
  pointer(element, 'pointermove', 20, 200);
  pointer(element, 'pointerup', 20, 200);
  expect(ranges().xAxis[0]).toMatchObject({ min: 500, max: 10500 });
  expect(ranges().yAxis[0]).not.toEqual({
    min: auto.yAxis[0].min,
    max: auto.yAxis[0].max,
  });

  fireEvent.click(screen.getByRole('button', { name: '自動' }));
  pointer(element, 'pointerdown', 300, 285);
  pointer(element, 'pointermove', 400, 285);
  pointer(element, 'pointerup', 400, 285);
  const scaled = ranges().xAxis[0];
  expect(scaled.max - scaled.min).toBeLessThan(10000);
});

it('歷史圖的 X 軸滾輪和拖曳固定多序列中最新的有效點', () => {
  const recent = {
    ...usage,
    points: points([1, 2, 3, 4, 5, 6, 7, 8, null, null]),
  };
  const series = [
    {
      ...power,
      points: points([10, 20, 30, 40, 50, 60, 70, null, null, null]),
    },
    recent,
  ];
  const { rerender } = render(
    <TrendChart series={series} historyNavigation formatTime={formatTime} />,
  );
  const element = plot();
  const position = ({ min, max }: Range, time: number) =>
    (time - min) / (max - min);
  const before = built().xAxis[0];
  fireEvent.wheel(element, { clientX: 80, clientY: 285, deltaY: -100 });
  const zoomed = ranges().xAxis[0];
  expect(zoomed.max - zoomed.min).toBeLessThan(before.max - before.min);
  expect(position(zoomed, 8000)).toBeCloseTo(position(before, 8000));

  pointer(element, 'pointerdown', 300, 285);
  pointer(element, 'pointermove', 350, 285);
  pointer(element, 'pointerup', 350, 285);
  const dragged = ranges().xAxis[0];
  expect(dragged.max - dragged.min).toBeLessThan(zoomed.max - zoomed.min);
  expect(position(dragged, 8000)).toBeCloseTo(position(before, 8000));

  rerender(
    <TrendChart
      series={[
        series[0],
        { ...recent, points: points([1, 2, 3, 4, 5, 6, 7, 8, 9, null]) },
      ]}
      historyNavigation
      formatTime={formatTime}
    />,
  );
  expect(built().xAxis[0]).toMatchObject({
    min: dragged.min + 1000,
    max: dragged.max + 1000,
  });
});

it('平移時回報檢視範圍；補上更早的資料後位置不變，還原時回報未指定', () => {
  const onRangeChange = vi.fn();
  const chart = (series: TrendSeries, timeStep: number) => (
    <TrendChart
      series={[series]}
      timeStep={timeStep}
      historyNavigation
      formatTime={formatTime}
      onRangeChange={onRangeChange}
    />
  );
  const { rerender } = render(chart(power, 1000));
  expect(onRangeChange).not.toHaveBeenCalled();
  const element = plot();
  pointer(element, 'pointerdown', 300, 100);
  pointer(element, 'pointermove', 340, 100);
  const moved = ranges().xAxis[0];
  expect(moved.min).toBeLessThan(500);
  expect(onRangeChange).toHaveBeenLastCalledWith({
    min: moved.min,
    max: moved.max,
  });

  // 補上更早的資料，並改用較長的間隔，最後一點的時間也跟著改變
  const older = Array.from({ length: 8 }, (_, index) => ({
    time: (index - 4) * 2000 + 5000,
    value: 1,
  }));
  rerender(chart({ ...power, points: older }, 2000));
  expect(built().xAxis[0]).toMatchObject({ min: moved.min, max: moved.max });
  pointer(element, 'pointerup', 340, 100);

  fireEvent.click(screen.getByRole('button', { name: '自動' }));
  expect(onRangeChange).toHaveBeenLastCalledWith(undefined);
});

it('平移後補上的資料超出垂直範圍時放大；手動調整過的 Y 軸不變', () => {
  const chart = (series: TrendSeries) => (
    <TrendChart
      series={[series]}
      timeStep={1000}
      historyNavigation
      formatTime={formatTime}
    />
  );
  const { rerender } = render(chart(power));
  const element = plot();
  const pan = () => {
    pointer(element, 'pointerdown', 300, 100);
    pointer(element, 'pointermove', 400, 100);
    pointer(element, 'pointerup', 400, 100);
  };
  const older = (value: number) => ({
    ...power,
    points: [
      ...Array.from({ length: 5 }, (_, index) => ({
        time: (index - 4) * 1000,
        value,
      })),
      ...power.points,
    ],
  });
  pan();
  const held = ranges().yAxis[0];
  rerender(chart(older(1)));
  expect(built().yAxis[0]).toMatchObject(held);
  rerender(chart(older(held.max * 3)));
  expect(built().yAxis[0].max).toBeGreaterThan(held.max * 3);

  fireEvent.wheel(element, { clientX: 20, clientY: 100, deltaY: -100 });
  const manual = ranges().yAxis[0];
  pan();
  expect(ranges().yAxis[0]).toMatchObject(manual);
});

it('歷史圖向後平移後，在 X 軸縮放會把最新點帶回右側', () => {
  render(
    <TrendChart series={[power]} historyNavigation formatTime={formatTime} />,
  );
  const element = plot();
  pointer(element, 'pointerdown', 300, 100);
  pointer(element, 'pointermove', 400, 100);
  pointer(element, 'pointerup', 400, 100);
  expect(ranges().xAxis[0].max).toBeLessThan(10000);

  fireEvent.wheel(element, { clientX: 80, clientY: 285, deltaY: -100 });
  expect(ranges().xAxis[0].max).toBe(10000);
});

it('歷史圖的 Y 軸滾輪和拖曳固定該圖層可見期間的中位數', () => {
  const series = [
    {
      ...power,
      events: [],
      references: [{ label: '參考', value: 200, colorIndex: 0 }],
      points: points([1, 1, 1, 1, 1, 1, null, 20, 30, 80]),
    },
    usage,
  ];
  render(
    <TrendChart series={series} historyNavigation formatTime={formatTime} />,
  );
  const element = plot();
  for (let count = 0; count < 6; count += 1) {
    fireEvent.wheel(element, { clientX: 584, clientY: 90, deltaY: -100 });
  }
  const { xAxis, yAxis } = ranges();
  const median = 30;
  const position = ({ min, max }: Range) => (median - min) / (max - min);
  expect(xAxis[0].min).toBeGreaterThan(6000);

  fireEvent.wheel(element, { clientX: 20, clientY: 100, deltaY: -100 });
  const zoomed = ranges().yAxis[0];
  expect(zoomed.max - zoomed.min).toBeLessThan(yAxis[0].max - yAxis[0].min);
  expect(position(zoomed)).toBeCloseTo(position(yAxis[0]));

  pointer(element, 'pointerdown', 20, 100);
  pointer(element, 'pointermove', 20, 70);
  pointer(element, 'pointerup', 20, 70);
  expect(position(ranges().yAxis[0])).toBeCloseTo(position(yAxis[0]));
  expect(ranges().xAxis).toEqual(xAxis);
  expect(ranges().yAxis[1]).toEqual(yAxis[1]);
});

it('歷史圖每次拖曳以起始方向鎖定時間軸或所在圖層的 Y 軸', () => {
  const peak = {
    ...power,
    references: [],
    points: points([10, 20, 10, 20, 10, 20, 10, 20, 10, 1000]),
  };
  render(
    <TrendChart
      series={[peak, usage]}
      historyNavigation
      formatTime={formatTime}
    />,
  );
  const element = plot();
  const auto = built();
  pointer(element, 'pointerdown', 300, 100);
  pointer(element, 'pointermove', 302, 101);
  expect(ranges()).toBe(auto);
  pointer(element, 'pointermove', 400, 110);
  const horizontal = ranges().xAxis[0];
  pointer(element, 'pointermove', 400, 220);
  pointer(element, 'pointerup', 400, 220);
  expect(horizontal.min).toBeLessThan(auto.xAxis[0].min);
  expect(ranges().xAxis[0]).toEqual(horizontal);
  expect(ranges().yAxis.map(({ max }) => max)).toEqual(
    auto.yAxis.map(({ max }) => max),
  );

  pointer(element, 'pointerdown', 300, 90);
  pointer(element, 'pointermove', 310, 120);
  const vertical = ranges().yAxis[0];
  pointer(element, 'pointermove', 450, 120);
  pointer(element, 'pointerup', 450, 120);
  expect(vertical.min).toBeGreaterThan(auto.yAxis[0].min);
  expect(ranges().yAxis[0]).toEqual(vertical);
  expect(ranges().yAxis[1].max).toBe(auto.yAxis[1].max);
  expect(ranges().xAxis[0]).toEqual(horizontal);
});

it('資料更新時保留縮放，停在右緣時跟著前進', () => {
  const view = render(<TrendChart series={[power]} formatTime={formatTime} />);
  const element = plot();
  fireEvent.wheel(element, { clientX: 584, clientY: 100, deltaY: -100 });
  const before = ranges().xAxis[0];

  view.rerender(
    <TrendChart
      series={[
        {
          ...power,
          points: points([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110]),
        },
      ]}
      formatTime={formatTime}
    />,
  );

  expect(built().xAxis[0]).toMatchObject({
    min: before.min + 1000,
    max: before.max + 1000,
  });
  expect(chart.setOption.mock.calls.at(-1)![1]).toBe(false);
});

it('卸載時釋放圖表', () => {
  render(<TrendChart series={[power]} formatTime={formatTime} />).unmount();

  expect(chart.dispose).toHaveBeenCalled();
});

const temperature: TrendSeries = {
  id: 'avg',
  label: '平均',
  unit: '°C',
  colorIndex: 0,
  band: '最低到最高範圍',
  fit: true,
  points: [
    { time: 1000, value: 24, low: 22, high: 26 },
    { time: 2000, value: null, low: null, high: null },
    { time: 3000, value: 25, low: 23, high: 28 },
  ],
};

it('範圍畫成最低到最高的淡色帶，斷線處一起斷開，平均線不另外鋪底', () => {
  render(<TrendChart series={[temperature]} formatTime={formatTime} />);
  const [low, span, line] = built().series;
  expect(low.data).toEqual([
    [1000, 22],
    [2000, null],
    [3000, 23],
  ]);
  expect(span.data).toEqual([
    [1000, 4],
    [2000, null],
    [3000, 5],
  ]);
  expect(span.areaStyle).toBeTruthy();
  expect(low.areaStyle).toBeUndefined();
  expect(line.areaStyle).toBeUndefined();
});

it('提示框、圖例與表格列出平均、最低、最高', () => {
  render(<TrendChart series={[temperature]} formatTime={formatTime} />);
  const html = built().tooltip.formatter([{ value: [1000, 22] }]);
  expect(html).toMatch(/24\.0.*平均.*22\.0.*最低.*26\.0.*最高/s);
  expect(screen.getByRole('list', { name: '圖例' }).textContent).toContain(
    '最低到最高範圍',
  );
  expect(
    [...document.querySelectorAll('.chart__table thead th')].map(
      (cell) => cell.textContent,
    ),
  ).toEqual(['時間', '平均（°C）', '最低（°C）', '最高（°C）']);
});

it('貼近資料的圖層 Y 軸不從 0 起，其他圖層照舊', () => {
  render(<TrendChart series={[temperature, power]} formatTime={formatTime} />);
  const [fitted, zeroBased] = built().yAxis;
  expect(fitted.min).toBeGreaterThan(0);
  expect(fitted.min).toBeLessThanOrEqual(22);
  expect(fitted.max).toBeGreaterThanOrEqual(28);
  expect(zeroBased.min).toBe(0);
});
