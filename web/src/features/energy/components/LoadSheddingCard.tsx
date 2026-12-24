import { useMemo, useState } from 'react';
import { useLiveNow, TrendChart, type TrendSeries } from '@/shared/charts';
import { type Equipment, loadEquipmentData } from '@/features/equipment';
import {
  activeStages,
  loadLoadShedding,
  type LoadShedding,
} from '../model/load-shedding';
import { demoDemand, simulateShedding } from '../model/load-shedding-sim';
import './load-shedding-card.css';

const clock = (time: number) =>
  new Date(time).toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const kw = (value: number) =>
  value.toLocaleString('en-US', { maximumFractionDigits: 1 });

/** 卡片要顯示的內容：由設定與「現在」算出，每次即時更新重新計算。 */
function viewOf(config: LoadShedding, now: number, equipment: Equipment[]) {
  const stages = activeStages(config);
  const demand = demoDemand('load-shedding', config.threshold, now);
  const run = simulateShedding(config, demand);
  // 目前量測值已經是卸載後的結果
  const current = run.effective.at(-1)?.value ?? 0;
  const name = (id: string) =>
    equipment.find((item) => item.id === id)?.name ?? '（已不存在）';
  const effectiveAt = new Map(
    run.effective.map(({ time, value }) => [time, value]),
  );
  // 趨勢圖：卸載後的需量曲線、契約容量與門檻參考線、卸載與復歸標記
  const trend: TrendSeries[] = [
    {
      id: 'demand',
      label: '需量',
      unit: 'kW',
      digits: 1,
      colorIndex: 0,
      points: run.effective,
      references: [
        { label: '契約容量', value: config.contractKw, colorIndex: 7 },
        { label: '卸載門檻', value: config.threshold, colorIndex: 1 },
        { label: '復歸', value: config.restoreBelow, colorIndex: 2 },
      ],
      events: run.events.map((event) => ({
        time: event.time,
        value: effectiveAt.get(event.time) ?? event.demand,
        label: `${event.kind}第 ${event.stage} 階段`,
        detail: `實際需量 ${kw(event.demand)} kW・設備：${
          stages[event.stage - 1].equipmentIds.map(name).join('、') || '—'
        }`,
        colorIndex: event.kind === '卸載' ? 1 : 2,
      })),
    },
  ];
  return { stages, run, current, trend };
}

/** 未啟用的需量卸載卡片；監控總覽尚無後端的卸載狀態來源時也顯示此空狀態。 */
export function LoadSheddingDisabledCard() {
  return (
    <section className="panel shedding-card wide" aria-label="需量卸載">
      <header>
        <h2>需量卸載</h2>
        <span className="status" data-state="離線">
          未啟用
        </span>
      </header>
      <p className="hint">
        尚未啟用需量卸載。工程人員可在「工程區 → 圖控 → 能源管理 →
        電表」頁設定契約容量、卸載門檻與各階段的設備群組。
      </p>
    </section>
  );
}

/**
 * 監控總覽與電表頁的需量卸載卡片：契約容量、目前需量與使用率、
 * 需量趨勢圖（含契約容量、門檻、復歸線與卸載復歸標記）、各階段狀態與警報、最近事件。
 * 未啟用時仍顯示卡片並說明設定位置。預覽以示範需量即時重播；正式版由服務回報實際狀態。
 */
export function LoadSheddingCard() {
  const [config] = useState(loadLoadShedding);
  if (!config.enabled) return <LoadSheddingDisabledCard />;
  return <ActiveCard config={config} />;
}

function ActiveCard({ config }: { config: LoadShedding }) {
  const live = useLiveNow();
  const [equipment] = useState(() => loadEquipmentData().equipment);
  // 預設只顯示數值；展開後才顯示使用率條、趨勢圖、各階段與事件
  const [expanded, setExpanded] = useState(false);
  const { stages, run, current, trend } = useMemo(
    () => viewOf(config, live.now, equipment),
    [config, live.now, equipment],
  );
  const usage = (current / config.contractKw) * 100;
  const percent = (value: number) =>
    `${Math.min(Math.max((value / config.contractKw) * 100, 0), 100)}%`;
  // 每個階段最近一次卸載的時間
  const shedAt = (stage: number) =>
    [...run.events]
      .reverse()
      .find((event) => event.kind === '卸載' && event.stage === stage)?.time;
  const status =
    run.shed === 0
      ? '正常'
      : run.shed === stages.length
        ? '全部卸載'
        : '卸載中';

  return (
    <section className="panel shedding-card wide" aria-label="需量卸載">
      <header>
        <h2>需量卸載</h2>
        <span className="status" data-state={run.shed === 0 ? '正常' : '異常'}>
          {status}
        </span>
        <small>示範數據</small>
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
            {kw(config.contractKw)} <small>kW</small>
          </dd>
        </div>
        <div>
          <dt>目前需量</dt>
          <dd>
            {kw(current)} <small>kW</small>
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
            {kw(config.threshold)} <small>／</small> {kw(config.restoreBelow)}{' '}
            <small>kW</small>
          </dd>
        </div>
      </dl>

      {expanded && (
        <div id="shedding-card-detail">
          <div
            className="shedding-card__bar"
            role="img"
            aria-label={`目前需量 ${kw(current)} kW，佔契約容量 ${kw(usage)}%`}
          >
            <span
              className="shedding-card__fill"
              data-over={current > config.threshold || undefined}
              style={{ width: percent(current) }}
            />
            <span
              className="shedding-card__mark"
              style={{ left: percent(config.threshold) }}
              title={`卸載門檻 ${kw(config.threshold)} kW`}
            />
            <span
              className="shedding-card__mark shedding-card__mark--restore"
              style={{ left: percent(config.restoreBelow) }}
              title={`復歸 ${kw(config.restoreBelow)} kW`}
            />
          </div>

          <TrendChart
            series={trend}
            height={260}
            formatTime={clock}
            live={{
              updatedAt: live.now,
              paused: live.paused,
              onTogglePause: live.togglePause,
            }}
          />

          <div className="shedding-card__body">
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
                {stages.map((stage, index) => {
                  const isShed = index < run.shed;
                  const at = shedAt(index + 1);
                  return (
                    <tr key={index} data-shed={isShed || undefined}>
                      <th scope="row">第 {index + 1} 階段</th>
                      <td>
                        {isShed
                          ? `已卸載${at ? `（${clock(at)}）` : ''}`
                          : '待機'}
                      </td>
                      <td>{stage.equipmentIds.length} 台</td>
                      <td>
                        {isShed ? (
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

            <div className="shedding-card__events">
              <h3>最近的卸載與復歸</h3>
              {run.events.length === 0 ? (
                <p className="hint">近 24 小時沒有卸載。</p>
              ) : (
                <ul>
                  {[...run.events]
                    .reverse()
                    .slice(0, 6)
                    .map((event) => (
                      <li key={`${event.time}-${event.kind}-${event.stage}`}>
                        <time>{clock(event.time)}</time>
                        <span data-kind={event.kind}>
                          {event.kind}第 {event.stage} 階段
                        </span>
                        <small>需量 {kw(event.demand)} kW</small>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
