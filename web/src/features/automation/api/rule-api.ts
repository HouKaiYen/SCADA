import { queryOptions } from '@tanstack/react-query';
import {
  allMessages,
  api,
  ConflictError,
  NotFoundError,
  onIdentityReset,
  send,
  ValidationError,
} from '@/shared/api';
import type { AutomationRule, RuleLiveState } from '../model/rule';
import type { GraphProblem, RuleGraph } from '../model/rule-graph';

type Client = typeof api;

type ApiContent = RuleGraph & { readonly name: string };

type ApiItem = {
  readonly id: string;
  readonly revision: number;
  readonly name: string;
  readonly enabled: boolean;
  /** 只給工程人員 */
  readonly draft: ApiContent | null;
  readonly published: ApiContent | null;
  readonly hasUnpublishedChanges: boolean;
  readonly pausedReason: string | null;
  readonly lastTriggeredAt: string | null;
  readonly state: RuleLiveState | null;
};

/** 伺服器會把沒填的 between 上限寫成 null，畫面的節點圖則省略。 */
const toGraph = ({ nodes, edges }: RuleGraph): RuleGraph => ({
  nodes: nodes.map((node) => {
    if (node.config.kind !== 'compare' || node.config.value2 !== null)
      return node;
    const { kind, op, value } = node.config;
    return { ...node, config: { kind, op, value } };
  }),
  edges,
});

function toRule(item: ApiItem): AutomationRule {
  const published = item.published ? toGraph(item.published) : undefined;
  return {
    id: item.id,
    name: item.name,
    revision: item.revision,
    draftName: item.draft?.name ?? item.name,
    draft: item.draft
      ? toGraph(item.draft)
      : (published ?? { nodes: [], edges: [] }),
    ...(published && { published }),
    hasDraft: item.hasUnpublishedChanges,
    enabled: item.enabled,
    ...(item.pausedReason && { pausedReason: item.pausedReason }),
    ...(item.lastTriggeredAt && { lastTriggered: item.lastTriggeredAt }),
    ...(item.state && { state: item.state }),
  };
}

export async function loadRules(
  client: Client = api,
): Promise<AutomationRule[]> {
  const body: unknown = await send(client.GET('/api/control/interlocks'));
  return (body as ApiItem[]).map(toRule);
}

let current: readonly AutomationRule[] = [];
onIdentityReset(() => {
  current = [];
});

/** 最近一次讀到的規則，供點位設定的確認訊息同步查詢；由 `rulesQuery` 載入。 */
export const currentRules = () => current;

export const rulesQuery = queryOptions({
  queryKey: ['interlocks'],
  queryFn: async () => (current = await loadRules()),
});

export async function loadAutomationSwitch(client: Client = api) {
  const body: unknown = await send(client.GET('/api/control/interlock-switch'));
  return body as { readonly paused: boolean };
}

export const automationSwitchQuery = queryOptions({
  queryKey: ['interlock-switch'],
  queryFn: () => loadAutomationSwitch(),
});

export const setAutomationPaused = (paused: boolean, client: Client = api) =>
  send(client.PATCH('/api/control/interlock-switch', { body: { paused } }));

const at = (id: string, revision: number) => ({
  path: { id },
  query: { revision },
});

async function revisionOf(request: ReturnType<typeof send>) {
  const body = await request;
  return (body as { revision?: number } | undefined)?.revision ?? 0;
}

/** 儲存草稿（新規則的修訂號為 0），回傳新修訂號。 */
export const saveRuleDraft = (
  id: string,
  revision: number,
  name: string,
  { nodes, edges }: RuleGraph,
  client: Client = api,
) =>
  revisionOf(
    send(
      client.PUT('/api/control/interlocks/{id}/draft', {
        params: { path: { id } },
        body: { revision, definition: { name, nodes, edges } as never },
      }),
    ),
  );

export const publishRule = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  revisionOf(
    send(
      client.POST('/api/control/interlocks/{id}/revisions', {
        params: at(id, revision),
      }),
    ),
  );

export const setRuleEnabled = (
  id: string,
  revision: number,
  enabled: boolean,
  client: Client = api,
) =>
  revisionOf(
    send(
      client.PATCH('/api/control/interlocks/{id}', {
        params: at(id, revision),
        body: { enabled },
      }),
    ),
  );

export const deleteRule = (
  id: string,
  revision: number,
  client: Client = api,
) =>
  send(
    client.DELETE('/api/control/interlocks/{id}', {
      params: at(id, revision),
    }),
  );

export type PreviewState = {
  readonly results: Readonly<Record<string, boolean | null>>;
  readonly timers: Readonly<Record<string, number>>;
};

export type PreviewInput = {
  readonly definition: RuleGraph;
  readonly points: Readonly<Record<string, number | null>>;
  readonly alarms: Readonly<Record<string, boolean | null>>;
  readonly window: Readonly<Record<string, boolean>>;
  readonly previous?: PreviewState;
};

export type PreviewResult = {
  readonly results: Readonly<Record<string, number | boolean | null>>;
  readonly remaining: Readonly<Record<string, number>>;
  readonly timers: Readonly<Record<string, number>>;
  readonly dispatches: readonly {
    readonly pointId: string;
    readonly arming: boolean;
    readonly value: number;
    readonly onTrue: boolean;
  }[];
  readonly notices: readonly {
    readonly level: string | null;
    readonly text: string;
    readonly onTrue: boolean;
  }[];
};

/** 試算一次：不儲存、不送控制。 */
export async function previewRule(
  id: string,
  input: PreviewInput,
  client: Client = api,
): Promise<PreviewResult> {
  const body: unknown = await send(
    client.POST('/api/control/interlocks/{id}/evaluation-previews', {
      params: { path: { id } },
      body: input as never,
    }),
  );
  return body as PreviewResult;
}

/** 畫面上的規則已經過期：他人改過（409，含震盪保護自動停用）或刪除（404）。 */
export const isStale = (error: unknown) =>
  error instanceof ConflictError || error instanceof NotFoundError;

/** 發布檢查的問題；nodeId 指出是哪個節點。 */
export function publishProblems(error: unknown): GraphProblem[] {
  if (!(error instanceof ValidationError) || !Array.isArray(error.details))
    return [];
  return (error.details as { nodeId?: string | null; text: string }[]).map(
    ({ nodeId, text }) => ({ ...(nodeId && { nodeId }), text }),
  );
}

/** 寫入失敗的說明。 */
export function ruleFailure(error: unknown) {
  if (isStale(error)) return '其他人已修改或刪除這條規則，已重新讀取最新內容。';
  if (publishProblems(error).length) return '發布檢查未通過，請處理下列問題。';
  if (error instanceof ValidationError)
    return Object.keys(error.fieldErrors).length
      ? allMessages(error)
          .map(({ message }) => message)
          .join('、')
      : '規則內容無效，請確認名稱（80 字內）與節點設定。';
  return error instanceof Error ? error.message : '儲存失敗，請稍後再試。';
}
