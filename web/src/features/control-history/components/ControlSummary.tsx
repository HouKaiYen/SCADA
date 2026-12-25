import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { sourceNames } from '@/features/automation';
import { valueText } from '@/features/control-targets';
import { loadEquipmentData } from '@/features/equipment';
import { scheduleCatalog } from '@/features/schedules';
import { NotFoundError } from '@/shared/api';
import { historyQuery, summaryQuery } from '../api/control-queries';
import {
  overriddenManual,
  toRecord,
  type ControlCommandView,
} from '../model/control-history';
import './control-history.css';

const timeText = (ms: number) =>
  new Date(ms).toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const weekdayText = (at: string) =>
  new Date(at).toLocaleString('zh-TW', {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

const who = ({ source, actor }: ControlCommandView) =>
  `${sourceNames[source]}「${actor}」`;

/**
 * 控制對象的狀態摘要：最後一次由誰（手動、排程、連動）變更、下一次排程；展開看最近 20 筆。
 * 內容為伺服器上的實際紀錄；③ 的操作只改變預覽，不寫入紀錄。
 */
export function ControlSummary({
  pointId,
  arming,
  previewNote = false,
  historyOnly = false,
}: {
  pointId: string;
  arming: boolean;
  /** ③ 預覽：註明預覽中的操作不會記錄 */
  previewNote?: boolean;
  /** 旁邊已顯示最後變更與下次排程時，只列可展開的紀錄與未成功的結果 */
  historyOnly?: boolean;
}) {
  const kind = arming ? 'arming' : 'control';
  const [open, setOpen] = useState(false);
  const summary = useQuery(summaryQuery(pointId, kind));
  const history = useQuery({
    ...historyQuery(pointId, kind),
    enabled: open,
  });
  // 尚未存到伺服器的點位沒有紀錄可查
  if (summary.isError && !(summary.error instanceof NotFoundError))
    return (
      <p className="control-summary" role="status">
        控制紀錄讀取失敗：{summary.error.message}
      </p>
    );
  const { last, next } = summary.data ?? {};
  // 沒有紀錄也沒有排程時不顯示，避免卡片雜亂
  if (!last && (historyOnly || !next)) return null;

  const names = scheduleCatalog(loadEquipmentData());
  const text = (command: { value: number; released?: boolean }) =>
    command.released
      ? '交還設備自動控制'
      : valueText(names, pointId, command.value, arming);
  const latest = last ? toRecord(last) : undefined;
  const recent = (history.data ?? []).map(toRecord);
  const overridden = overriddenManual(recent);

  return (
    <details
      className="control-summary"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>
        {historyOnly && latest ? (
          `控制紀錄${latest.result === '成功' ? '' : `・最後一次${latest.result}`}`
        ) : latest ? (
          <>
            最後：{who(latest)} {timeText(latest.at)} {text(latest)}{' '}
            {latest.result}
          </>
        ) : (
          '尚無控制紀錄'
        )}
        {!historyOnly && (
          <span className="control-summary__next">
            ・
            {next
              ? `下次排程：${weekdayText(next.at)} ${text(next)}`
              : '無排程'}
          </span>
        )}
      </summary>
      {overridden?.overriddenBy && (
        <p className="control-summary__warn">
          手動操作{' '}
          {Math.round((overridden.overriddenBy.at - overridden.at) / 1000)}{' '}
          秒後被{who(overridden.overriddenBy)}改掉
        </p>
      )}
      {previewNote && (
        <p className="hint">預覽中的操作不會記錄；以下為伺服器上的實際紀錄。</p>
      )}
      {history.isError && (
        <p role="status">控制紀錄讀取失敗：{history.error.message}</p>
      )}
      {recent.length > 0 && (
        <ol>
          {recent.map((command) => (
            <li key={command.id}>
              <time>{timeText(command.at)}</time>
              <span
                className="control-summary__source"
                data-source={command.source}
              >
                {sourceNames[command.source]}
              </span>
              {command.actor} {text(command)}{' '}
              <span className="control-summary__result">{command.result}</span>
              {command.overriddenBy &&
                command.overriddenBy.value !== command.value && (
                  <small>
                    {timeText(command.overriddenBy.at)} 被
                    {who(command.overriddenBy)}覆蓋
                  </small>
                )}
            </li>
          ))}
        </ol>
      )}
      {next && (
        <p className="control-summary__schedule">
          下次排程「{next.name}」：{weekdayText(next.at)} {text(next)}
        </p>
      )}
    </details>
  );
}
