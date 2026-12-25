import {
  targetValid,
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import type { Schedule } from '../api/schedule-api';
import type { ScheduleTarget } from '../model/schedule';
import { scheduleText, targetLabel } from '../model/schedule-text';

const timeText = (date: Date) =>
  date.toLocaleString('zh-TW', {
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

/** 排程清單。 */
export function ScheduleTable({
  catalog,
  items,
  hidden,
  selected,
  busy,
  rightsOf,
  onSelect,
  onEnabledChange,
}: {
  catalog: ControlTargetCatalog;
  items: readonly Schedule[];
  hidden: boolean;
  selected?: string;
  /** 寫入中 */
  busy: boolean;
  rightsOf: (item: Schedule) => { readonly publish: boolean };
  onSelect: (id: string) => void;
  onEnabledChange: (item: Schedule, enabled: boolean) => void;
}) {
  const serverInvalid = (item: Schedule, target: ScheduleTarget) =>
    item.targets.some(
      (view) =>
        view.pointId === target.pointId &&
        view.arming === target.arming &&
        !view.valid,
    );
  const listLabel = (item: Schedule, target: ScheduleTarget) =>
    targetLabel(catalog, target) +
    (serverInvalid(item, target) &&
    targetValid(catalog, target.pointId, target.arming)
      ? '（對象無效）'
      : '');

  return (
    <table className="automation__table" hidden={hidden}>
      <thead>
        <tr>
          <th scope="col">啟用</th>
          <th scope="col">名稱</th>
          <th scope="col">控制對象</th>
          <th scope="col">時間表</th>
          <th scope="col">下次執行</th>
          <th scope="col">發布</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => {
          const definition = item.published ?? item.draft;
          // 對象全部無效時不會執行
          const allInvalid =
            definition.targets.length > 0 &&
            definition.targets.every(
              (target) =>
                !targetValid(catalog, target.pointId, target.arming) ||
                serverInvalid(item, target),
            );
          const next = item.next;
          return (
            <tr key={item.id} data-selected={item.id === selected || undefined}>
              <td>
                {item.published ? (
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={`啟用「${item.name}」`}
                    checked={item.enabled}
                    disabled={busy || !rightsOf(item).publish}
                    onChange={(event) =>
                      onEnabledChange(item, event.target.checked)
                    }
                  />
                ) : (
                  <small title="發布後才能啟用">—</small>
                )}
              </td>
              <th scope="row">
                <button
                  type="button"
                  className="link-button"
                  aria-pressed={item.id === selected}
                  onClick={() => onSelect(item.id)}
                >
                  {item.name}
                </button>
              </th>
              <td>
                {definition.targets
                  .map((target) => listLabel(item, target))
                  .join('、') || '—'}
              </td>
              <td>{scheduleText(definition)}</td>
              <td data-label="下次執行">
                {next ? (
                  <>
                    {timeText(new Date(next.at))}
                    <small>
                      {next.actions
                        .map(
                          ({ pointId, arming, value }) =>
                            `${targetLabel(catalog, { pointId, arming })}：${valueText(catalog, pointId, value, arming)}`,
                        )
                        .join('、')}
                    </small>
                  </>
                ) : item.published && !item.enabled ? (
                  '停用'
                ) : allInvalid ? (
                  <span className="schedule-list__invalid">
                    對象無效，不執行
                  </span>
                ) : (
                  '—'
                )}
              </td>
              <td data-label="發布">
                {!item.published
                  ? '草稿'
                  : item.hasDraft
                    ? '已發布・有未發布的草稿'
                    : '已發布'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
