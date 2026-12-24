import { isActionKind } from './rule-graph';
import type { AutomationRule } from './rule';

export type RuleStatus = { readonly text: string; readonly note?: string };

/** 清單「目前狀態」欄：依發布、啟停、總開關與伺服器回報的即時狀態。 */
export function ruleStatus(
  rule: AutomationRule,
  { paused, invalid }: { paused: boolean; invalid: boolean },
): RuleStatus {
  if (!rule.published) return { text: '未發布' };
  if (!rule.enabled)
    return rule.pausedReason
      ? { text: '已自動暫停', note: rule.pausedReason }
      : { text: '停用' };
  if (paused) return { text: '全部暫停' };
  if (invalid) return { text: '對象無效' };
  if (rule.sample) return { text: '已啟用（範例）' };
  const { state } = rule;
  if (!state) return { text: '等待判斷' };
  if (state.reason) return { text: '資料不可用', note: state.reason };
  const values = rule.published.nodes
    .filter(({ config }) => isActionKind(config.kind))
    .map(({ id }) => state.results[id]);
  if (values.some((value) => value === null || value === undefined))
    return { text: '資料不可用' };
  return { text: values.includes(true) ? '成立' : '未成立' };
}
