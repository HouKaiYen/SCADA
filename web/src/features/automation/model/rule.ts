import { newGuid } from '@/shared/lib';
import type { RuleGraph } from './rule-graph';

/** 背景工作寫入的即時狀態；停用、未發布或總開關暫停時沒有。 */
export type RuleLiveState = {
  readonly results: Readonly<Record<string, number | boolean | null>>;
  readonly remaining: Readonly<Record<string, number>>;
  /** 輸入資料不可用的說明 */
  readonly reason: string | null;
};

export type AutomationRule = {
  readonly id: string;
  /** 清單顯示的名稱：已發布的名稱，未發布過為草稿名稱 */
  readonly name: string;
  /** 0 或省略＝尚未存到伺服器 */
  readonly revision?: number;
  readonly draftName?: string;
  /** 編輯中的內容（草稿） */
  readonly draft: RuleGraph;
  /** 已發布的內容；未發布過為 undefined */
  readonly published?: RuleGraph;
  /** 伺服器判斷的「有未發布的修改」 */
  readonly hasDraft?: boolean;
  readonly enabled: boolean;
  readonly pausedReason?: string;
  /** 最後觸發時間（ISO） */
  readonly lastTriggered?: string;
  readonly state?: RuleLiveState;
  /** 【畫面範例】虛擬按鍵的連動：只保存在本瀏覽器，不由伺服器執行 */
  readonly sample?: true;
};

const canonical = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item !== null && item !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, canonical(item)]),
  );
};

/** 兩份規則內容是否相同；不受鍵的順序與省略的空值影響。 */
export const sameGraph = (a: RuleGraph, b: RuleGraph) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export const hasUnpublished = (rule: AutomationRule) =>
  !rule.published || (rule.hasDraft ?? !sameGraph(rule.published, rule.draft));

let counter = 0;
export const createNodeId = () => `n${Date.now().toString(36)}${++counter}`;

/** 尚未儲存的新規則；第一次儲存或發布時建立。 */
export const emptyRule = (name: string): AutomationRule => ({
  id: newGuid(),
  name,
  draft: { nodes: [], edges: [] },
  enabled: false,
});
