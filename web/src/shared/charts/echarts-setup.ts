import { BarChart, LineChart, PieChart } from 'echarts/charts';
import {
  DataZoomInsideComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import * as echarts from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';

// 只載入用得到的元件；趨勢圖、長條圖與之後的圓餅圖共用同一份設定
echarts.use([
  LineChart,
  BarChart,
  PieChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  // 參考線（契約容量、門檻）與事件標記（卸載、復歸）
  MarkLineComponent,
  MarkPointComponent,
  DataZoomInsideComponent,
  CanvasRenderer,
]);

export { echarts };
