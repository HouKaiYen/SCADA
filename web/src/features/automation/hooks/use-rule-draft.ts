import { useState } from 'react';
import type { ControlTargetCatalog } from '@/features/control-targets';
import { fitCompares } from '../model/rule-catalog';
import { sameGraph, type AutomationRule } from '../model/rule';
import type { RuleGraph } from '../model/rule-graph';

const contentOf = (rule: AutomationRule) => ({
  revision: rule.revision ?? 0,
  name: rule.draftName ?? rule.name,
  graph: rule.draft,
});

const sameContent = (
  a: { name: string; graph: RuleGraph },
  b: { name: string; graph: RuleGraph },
) => a.name === b.name && sameGraph(a.graph, b.graph);

/** 編輯中的名稱與規則圖，以及伺服器內容更新時的合併方式。 */
export function useRuleDraft({
  rule,
  catalog,
  readOnly,
  onReplaced,
}: {
  rule: AutomationRule;
  catalog: ControlTargetCatalog;
  readOnly: boolean;
  /** 草稿整份換成伺服器內容時 */
  onReplaced: () => void;
}) {
  // 編輯所依據的伺服器內容與修訂號
  const [base, setBase] = useState(() => contentOf(rule));
  const [name, setName] = useState(base.name);
  const [graph, setGraph] = useState<RuleGraph>(() =>
    fitCompares(rule.draft, catalog),
  );
  const dirty = !sameContent({ name, graph }, base);
  const server = contentOf(rule);
  if (server.revision !== base.revision || !sameContent(server, base)) {
    // 內容沒被別人改（只是啟停等遞增修訂號、或就是剛存的內容）就跟上；
    // 編輯中而內容被別人改過時保留舊修訂號，儲存會回 409 再重新讀取
    if (sameContent(server, base) || sameContent(server, { name, graph }))
      setBase(server);
    else if (
      readOnly ||
      sameContent(
        { name, graph },
        { name: base.name, graph: fitCompares(base.graph, catalog) },
      )
    ) {
      setBase(server);
      setName(server.name);
      setGraph(fitCompares(server.graph, catalog));
      onReplaced();
    }
  }
  const unsaved = dirty || base.revision === 0;

  return {
    revision: base.revision,
    name,
    setName,
    graph,
    setGraph,
    dirty,
    unsaved,
  };
}
