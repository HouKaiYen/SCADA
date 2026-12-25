import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { canViewSubsystem, grantsQuery, sessionQuery } from '@/features/auth';
import { saveFailure } from '@/shared/api';
import { TrendChart, type TrendSeries } from '@/shared/charts';
import { LoadError, LoadingBlock } from '@/shared/ui';
import {
  demandSettingsQuery,
  demandStateQuery,
  demandTrendQuery,
  switchDemandShedding,
  type DemandEvent,
  type DemandSettings,
  type DemandState,
} from '../api/demand-shedding';
import { energySettingsQuery } from '../api/energy-store';
import './load-shedding-card.css';

const clock = (time: number) =>
  new Date(time).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const dateClock = (time: number) => {
  const date = new Date(time);
  return `${date.getMonth() + 1}/${date.getDate()} ${clock(time)}`;
};
const kw = (value: number | null) =>
  value === null
    ? '—'
    : value.toLocaleString('en-US', { maximumFractionDigits: 1 });
const directions = { shed: '卸載', restore: '復歸', end: '結束' } as const;
const titleOf = ({ direction, stage }: DemandEvent) =>
  `${directions[direction]}第 ${stage} 階段`;

/**
 * 監控總覽與電表頁的需量卸載卡片：契約容量、目前需量與使用率、
 * 需量趨勢圖（含契約容量、門檻、復歸線與卸載復歸標記）、各階段狀態與警報、最近事件。
 * 未啟用時仍顯示卡片並說明設定位置；不登入的訪客與不能查看能源的帳號不顯示。
 */
export function LoadSheddingCard() {
  const { data: session } = useQuery(sessionQuery);
  const allowed = !session?.visitor && canViewSubsystem(session, 'energy');
  const settings = useQuery({
    ...demandSettingsQuery,
    enabled: allowed,
    refetchInterval: 60_000,
  });
  const state = useQuery({ ...demandStateQuery, enabled: allowed });
  if (!allowed) return null;
  if (!settings.data || !state.data) {
    const failed = [settings, state].find((query) => query.isError);
    return failed ? (
      <LoadError
        what="需量卸載"
        error={failed.error}
        onRetry={() => void Promise.all([settings.refetch(), state.refetch()])}
      />
    ) : (
      <LoadingBlock what="需量卸載" minHeight={120} />
    );
  }
  return (
    <Card
      settings={settings.data}
      state={state.data}
      stale={state.isError || settings.isError}
    />
  );
}

/** 啟用或停用；只有工程人員與有「開關需量卸載連動」權限的帳號看得到。 */
function SwitchButton({ settings }: { settings: DemandSettings }) {
  const { data: grants } = useQuery(grantsQuery);
  const toggle = useMutation({
    mutationFn: () =>
      switchDemandShedding(settings.revision, !settings.enabled),
    onSettled: (_data, _error, _input, _result, { client }) =>
      client.invalidateQueries({ queryKey: ['demand-shedding'] }),
  });
  if (!grants?.fullAccess && !grants?.switches?.includes('loadSheddingSwitch'))
    return null;
  const message = settings.enabled
    ? '停用後，已卸載的設備會維持停止，需由人員自行開啟。確定停用需量卸載？'
    : '啟用後，需量超過門檻時會自動停止各階段的設備。確定啟用需量卸載？';
  return (
    <>
      <button
        type="button"
        disabled={toggle.isPending}
        onClick={() => {
          if (window.confirm(message)) toggle.mutate();
        }}
      >
        {settings.enabled ? '停用' : '啟用'}
      </button>
      {toggle.isError && <p role="alert">{saveFailure(toggle.error)}</p>}
    </>
  );
}

function Card({
  settings,
  state,
  stale,
}: {
  settings: DemandSettings;
  state: DemandState;
  /** 最近一次更新失敗，畫面為先前的內容 */
  stale: boolean;
}) {
  // 預設只顯示數值；展開後才顯示使用率條、趨勢圖、各階段與事件
  const [expanded, setExpanded] = useState(false);
  if (!state.enabled)
    return (
      <section className="panel shedding-card wide" aria-label="需量卸載">
        <header>
          <h2>需量卸載</h2>
          <span className="status" data-state="離線">
            未啟用
          </span>
          <SwitchButton settings={settings} />
        </header>
        <p className="hint">
          尚未啟用需量卸載。工程人員可在「工程區 → 圖控 → 能源管理 →
          電表」頁設定契約容量、卸載門檻與各階段的設備群組。
        </p>
      </section>
    );

  const { contractKw, thresholdKw, restoreBelowKw } = settings;
  const { demandKw } = state;
  const shed = state.stages.filter(({ shedAt }) => shedAt).length;
  const usage =
    demandKw === null || !contractKw ? null : (demandKw / contractKw) * 100;
  const percent = (value: number | null) =>
    `${Math.min(Math.max(((value ?? 0) / (contractKw || 1)) * 100, 0), 100)}%`;
  const status =
    shed === 0 ? '正常' : shed === state.stages.length ? '全部卸載' : '卸載中';

  return (
    <section className="panel shedding-card wide" aria-label="需量卸載">
      <header>
        <h2>需量卸載</h2>
        <span className="status" data-state={shed === 0 ? '正常' : '異常'}>
          {status}
        </span>
        {demandKw === null && (
          <span className="status" data-state="離線">
            讀不到需量
          </span>
        )}
        {stale && <small role="alert">更新失敗，顯示先前的內容</small>}
        <SwitchButton settings={settings} />
        <button
          type="button"
          className="link-button"
          aria-expanded={expanded}
          aria-controls="shedding-card-detail"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? '收合' : '展開'}
        </button>
      </header>

      <dl className="shedding-card__figures">
        <div>
          <dt>契約容量</dt>
          <dd>
            {kw(contractKw)} <small>kW</small>
          </dd>
        </div>
        <div>
          <dt>目前需量</dt>
          <dd>
            {kw(demandKw)} <small>kW</small>
          </dd>
        </div>
        <div>
          <dt>使用率</dt>
          <dd>
            {kw(usage)} <small>%</small>
          </dd>
        </div>
        <div>
          <dt>卸載門檻／復歸</dt>
          <dd>
            {kw(thresholdKw)} <small>／</small> {kw(restoreBelowKw)}{' '}
            <small>kW</small>
          </dd>
        </div>
      </dl>

      {expanded && (
        <div id="shedding-card-detail">
          <div
            className="shedding-card__bar"
            role="img"
            aria-label={
              demandKw === null
                ? '目前讀不到需量'
                : `目前需量 ${kw(demandKw)} kW，佔契約容量 ${kw(usage)}%`
            }
          >
            <span
              className="shedding-card__fill"
              data-over={(demandKw ?? 0) > (thresholdKw ?? 0) || undefined}
              style={{ width: percent(demandKw) }}
            />
            <span
              className="shedding-card__mark"
              style={{ left: percent(thresholdKw) }}
              title={`卸載門檻 ${kw(thresholdKw)} kW`}
            />
            <span
              className="shedding-card__mark shedding-card__mark--restore"
              style={{ left: percent(restoreBelowKw) }}
              title={`復歸 ${kw(restoreBelowKw)} kW`}
            />
          </div>

          <DemandTrend settings={settings} events={state.events} />

          <div className="shedding-card__body">
            <Stages settings={settings} state={state} />
            <Events events={state.events} />
          </div>
        </div>
      )}
    </section>
  );
}

/** 需量曲線、契約容量與門檻參考線、卸載與復歸標記。 */
function DemandTrend({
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

function Stages({
  settings,
  state,
}: {
  settings: DemandSettings;
  state: DemandState;
}) {
  return (
    <table className="shedding-card__stages">
      <caption>各階段</caption>
      <thead>
        <tr>
          <th scope="col">階段</th>
          <th scope="col">狀態</th>
          <th scope="col">設備</th>
          <th scope="col">警報</th>
        </tr>
      </thead>
      <tbody>
        {state.stages.map(({ stage: number, shedAt }) => {
          const stage = settings.stages[number - 1];
          return (
            <tr key={number} data-shed={!!shedAt || undefined}>
              <th scope="row">第 {number} 階段</th>
              <td>
                {shedAt ? `已卸載（${dateClock(Date.parse(shedAt))}）` : '待機'}
              </td>
              <td>{stage?.deviceIds.length ?? 0} 台</td>
              <td>
                {shedAt && stage ? (
                  <span
                    className="shedding-card__alarm"
                    data-level={stage.alarmLevel}
                  >
                    {stage.alarmLevel}・{stage.alarmText}
                  </span>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Events({ events }: { events: readonly DemandEvent[] }) {
  return (
    <div className="shedding-card__events">
      <h3>最近的卸載與復歸</h3>
      {events.length === 0 ? (
        <p className="hint">沒有卸載紀錄。</p>
      ) : (
        <ul>
          {events.slice(0, 6).map((event) => (
            <li key={`${event.at}-${event.direction}-${event.stage}`}>
              <time>{dateClock(Date.parse(event.at))}</time>
              <span data-kind={directions[event.direction]}>
                {titleOf(event)}
              </span>
              <small>需量 {kw(event.demandKw)} kW</small>
              {/* 結束時設備一律維持現狀，不逐台列出 */}
              {event.direction !== 'end' &&
                event.commands
                  .filter(({ result }) =>
                    ['failed', 'skipped'].includes(result),
                  )
                  .map((item) => (
                    <small
                      key={item.equipmentId}
                      className="shedding-card__result"
                      data-result={item.result}
                    >
                      {item.equipmentName}：{item.reason}
                    </small>
                  ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
