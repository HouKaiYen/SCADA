import type {
  DemandEvent,
  DemandSettings,
  DemandState,
} from '../api/demand-shedding';
import { dateClock, directions, kw, titleOf } from './shedding-format';

export function Stages({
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

export function Events({ events }: { events: readonly DemandEvent[] }) {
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
