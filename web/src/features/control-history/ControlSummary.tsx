import { sourceNames } from '@/features/automation/conflict';
import {
  loadCatalog,
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { loadSummary } from './control-history';
import './control-history.css';

let catalog: ControlTargetCatalog | undefined;
const catalogOnce = () => (catalog ??= loadCatalog());

const timeText = (ms: number) =>
  new Date(ms).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const weekdayText = (date: Date) =>
  date.toLocaleString('zh-TW', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/**
 * 控制對象的狀態摘要：最後一次由誰（手動、排程、連動）變更、下一次排程；展開看最近 20 筆。
 * 預覽中只有示範紀錄；③ 的操作只改變預覽，不寫入紀錄。
 */
export function ControlSummary({
  pointId,
  arming,
  previewNote = false,
}: {
  pointId: string;
  arming: boolean;
  /** ③ 預覽：註明預覽中的操作不會記錄 */
  previewNote?: boolean;
}) {
  const data = loadSummary(pointId, arming);
  const names = catalogOnce();
  const text = (value: number) => valueText(names, pointId, value, arming);
  const who = (
    source: keyof typeof sourceNames,
    actor: string,
    note?: string,
  ) => `${sourceNames[source]}「${actor}」${note ? `（${note}）` : ''}`;
  const { last, next, overriddenManual } = data;
  // 沒有紀錄也沒有排程時不顯示，避免卡片雜亂
  if (!last && !next) return null;

  return (
    <details className="control-summary">
      <summary>
        {last ? (
          <>
            最後：{who(last.source, last.actor, last.note)} {timeText(last.at)}{' '}
            {text(last.value)}
          </>
        ) : (
          '尚無控制紀錄'
        )}
        <span className="control-summary__next">
          ・
          {next
            ? `下次排程：${weekdayText(next.run.at)} ${text(next.value)}`
            : '無排程'}
        </span>
      </summary>
      {overriddenManual?.overriddenBy && (
        <p className="control-summary__warn">
          手動操作{' '}
          {Math.round(
            (overriddenManual.overriddenBy.at - overriddenManual.at) / 1000,
          )}{' '}
          秒後被
          {who(
            overriddenManual.overriddenBy.source,
            overriddenManual.overriddenBy.actor,
          )}
          改掉
        </p>
      )}
      {previewNote && (
        <p className="hint">
          預覽中的操作不會記錄；以下為伺服器上的實際紀錄（預覽為示範）。
        </p>
      )}
      {data.recent.length > 0 && (
        <ol>
          {data.recent.map((command) => (
            <li key={command.id}>
              <time>{timeText(command.at)}</time>
              <span
                className="control-summary__source"
                data-source={command.source}
              >
                {sourceNames[command.source]}
              </span>
              {command.actor}
              {command.note && `（${command.note}）`} {text(command.value)}
              {command.overriddenBy && (
                <small>
                  {command.overriddenBy.value === command.value
                    ? ''
                    : `被${who(command.overriddenBy.source, command.overriddenBy.actor)}覆蓋`}
                </small>
              )}
            </li>
          ))}
        </ol>
      )}
      {next && (
        <p className="control-summary__schedule">
          下次排程「{next.schedule}」：{weekdayText(next.run.at)}{' '}
          {text(next.value)}
        </p>
      )}
    </details>
  );
}
