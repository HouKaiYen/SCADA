import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { TrendChart, type TrendSeries } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  demandTrendQuery,
  type DemandEvent,
  type DemandSettings,
} from '../api/demand-shedding';
import { energySettingsQuery } from '../api/energy-store';
import { clock, kw, titleOf } from './shedding-format';

/** 需量曲線、契約容量與門檻參考線、卸載與復歸標記。 */
export function DemandTrend({
  settings,
  events,
}: {
  settings: DemandSettings;
  events: readonly DemandEvent[];
}) {
  const [paused, setPaused] = useState(false);
  const virtuals = useQuery(energySettingsQuery).data?.virtualMeters;
  const { sourceId } = settings;
  const trend = useQuery(
    demandTrendQuery(
      sourceId && virtuals
        ? { id: sourceId, virtual: virtuals.some(({ id }) => id === sourceId) }
        : undefined,
      paused,
    ),
  );
  if (!trend.data)
    return trend.isError ? (
      <LoadError
        what="需量趨勢"
        error={trend.error}
        onRetry={() => void trend.refetch()}
      />
    ) : (
      <LoadingBlock what="需量趨勢" minHeight={260} />
    );
  const points = trend.data;
  const references = [
    { label: '契約容量', value: settings.contractKw, colorIndex: 7 },
    { label: '卸載門檻', value: settings.thresholdKw, colorIndex: 1 },
    { label: '復歸', value: settings.restoreBelowKw, colorIndex: 2 },
  ].flatMap(({ value, ...item }) =>
    value === null ? [] : [{ ...item, value }],
  );
  const series: TrendSeries = {
    id: 'demand',
    label: '需量',
    unit: 'kW',
    digits: 1,
    colorIndex: 0,
    points,
    references,
    events: events.flatMap((event) => {
      // 標在事件所在的那一筆，滑過時才會一起顯示
      const at = Date.parse(event.at);
      const point = points.filter(({ time }) => time <= at).at(-1);
      const value = event.demandKw ?? point?.value;
      if (!point || value == null) return [];
      const devices = event.commands.map((item) => item.equipmentName);
      return [
        {
          time: point.time,
          value: point.value ?? value,
          label: titleOf(event),
          detail: `${clock(at)}・實際需量 ${kw(event.demandKw)} kW・設備：${
            devices.join('、') || '—'
          }`,
          colorIndex: event.direction === 'shed' ? 1 : 2,
        },
      ];
    }),
  };
  return (
    <TrendChart
      series={[series]}
      height={260}
      formatTime={clock}
      live={{
        updatedAt: trend.dataUpdatedAt,
        paused,
        onTogglePause: () => setPaused(!paused),
      }}
    />
  );
}
