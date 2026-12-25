import {
  targetValid,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import { describe, groupOfKind } from '../model/rule-catalog';
import type { RuleGraph } from '../model/rule-graph';
import { hasUnpublished, type AutomationRule } from '../model/rule';
import { ruleStatus } from '../model/rule-status';

function summary(
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
  group: 'input' | 'action',
) {
  const items = graph.nodes
    .filter(({ config }) => groupOfKind(config.kind) === group)
    .map(({ config }) => describe(catalog, config));
  return items.length ? items.join('、') : '—';
}

const timeText = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

/** 連動規則清單。 */
export function RuleTable({
  catalog,
  rules,
  selectedId,
  paused,
  canEngineer,
  canToggle,
  busy,
  onSelect,
  onEnabledChange,
}: {
  catalog: ControlTargetCatalog;
  rules: readonly AutomationRule[];
  selectedId?: string;
  /** 總開關已暫停 */
  paused: boolean;
  canEngineer: boolean;
  canToggle: boolean;
  /** 寫入中 */
  busy: boolean;
  onSelect: (id: string) => void;
  onEnabledChange: (item: AutomationRule, enabled: boolean) => void;
}) {
  return (
    <table className="automation__table">
      <thead>
        <tr>
          <th scope="col">啟用</th>
          <th scope="col">名稱</th>
          <th scope="col">輸入</th>
          <th scope="col">動作</th>
          <th scope="col">目前狀態</th>
          <th scope="col">最後觸發</th>
          <th scope="col">發布</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((item) => {
          const status = ruleStatus(item, {
            paused,
            // 操作人員的目錄只含部分設備，不在畫面上判斷對象
            invalid:
              canEngineer &&
              !!item.published?.nodes.some(
                ({ config }) =>
                  config.kind === 'action' &&
                  !targetValid(catalog, config.pointId, config.arming),
              ),
          });
          return (
            <tr
              key={item.id}
              data-selected={item.id === selectedId || undefined}
            >
              <td>
                {!item.published ? (
                  <small title="發布後才能啟用">—</small>
                ) : canToggle ? (
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label={`啟用「${item.name}」`}
                    checked={item.enabled}
                    disabled={busy}
                    onChange={(event) =>
                      onEnabledChange(item, event.target.checked)
                    }
                  />
                ) : (
                  <small>{item.enabled ? '啟用' : '停用'}</small>
                )}
              </td>
              <th scope="row">
                <button
                  type="button"
                  className="link-button"
                  aria-pressed={item.id === selectedId}
                  onClick={() => onSelect(item.id)}
                >
                  {item.name}
                </button>
              </th>
              <td>{summary(catalog, item.draft, 'input')}</td>
              <td>{summary(catalog, item.draft, 'action')}</td>
              <td>
                <span className="automation__status" data-status={status.text}>
                  {status.text}
                </span>
                {status.note && <small>{status.note}</small>}
              </td>
              <td>{timeText(item.lastTriggered)}</td>
              <td>
                {!item.published
                  ? '草稿'
                  : hasUnpublished(item)
                    ? '已發布・有未發布的草稿'
                    : '已發布'}
              </td>
            </tr>
          );
        })}
        {rules.length === 0 && (
          <tr>
            <td colSpan={7}>尚未建立連動規則。</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
