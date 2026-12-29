import { currentActor } from '@/features/auth';
import { useItemWrites } from '@/shared/lib';
import { confirmAction } from '@/shared/ui';
import {
  automationSwitchQuery,
  deleteRule,
  publishProblems,
  publishRule,
  ruleFailure,
  rulesQuery,
  saveRuleDraft,
  setAutomationPaused,
  setRuleEnabled,
} from '../api/rule-api';
import type {
  RuleSaveOutcome,
  RuleSaveRequest,
} from '../components/RuleEditor';
import type { AutomationRule } from '../model/rule';

/** 連動規則與總開關的寫入，以及尚未存到伺服器的新規則、失敗原因與結果提示。 */
export function useRuleWrites({
  onCreated,
  onRemoved,
}: {
  /** 從虛擬按鍵建立並存成草稿後 */
  onCreated: (id: string) => void;
  onRemoved: () => void;
}) {
  const writes = useItemWrites<AutomationRule>({
    invalidates: [
      rulesQuery.queryKey,
      automationSwitchQuery.queryKey,
      ['operation-log'],
      ['control-targets'],
    ],
    savedKey: rulesQuery.queryKey,
    describeFailure: ruleFailure,
  });
  const { send, setNotice } = writes;

  async function setEnabled(target: AutomationRule, enabled: boolean) {
    const failed = await send(target.id, () =>
      setRuleEnabled(target.id, target.revision ?? 0, enabled),
    );
    if (!failed)
      setNotice(
        `${currentActor()} 已${enabled ? '啟用' : '停用'}「${target.name}」，已寫入操作紀錄。`,
      );
  }

  async function switchAll(next: boolean) {
    if (
      next &&
      !(await confirmAction({
        action: '全部暫停',
        message: '暫停所有連動？暫停期間所有規則都不會執行。',
        danger: true,
      }))
    )
      return;
    const failed = await send('', () => setAutomationPaused(next));
    if (!failed)
      setNotice(
        `${currentActor()} 已${next ? '暫停所有連動' : '恢復所有連動'}，已寫入操作紀錄。`,
      );
  }

  async function save(
    target: AutomationRule,
    { name, graph, publish, revision, unsaved }: RuleSaveRequest,
  ): Promise<RuleSaveOutcome> {
    const failed = await send(target.id, async () => {
      const saved = unsaved
        ? await saveRuleDraft(target.id, revision, name, graph)
        : revision;
      if (publish) await publishRule(target.id, saved);
    });
    return { done: !failed, problems: publishProblems(failed?.error) };
  }

  /** 從虛擬按鍵建立：先存成草稿，再選取供編輯 */
  async function createDraft(created: AutomationRule) {
    const failed = await send(created.id, () =>
      saveRuleDraft(created.id, 0, created.name, created.draft),
    );
    if (failed) return;
    onCreated(created.id);
  }

  async function remove(target: AutomationRule) {
    const removed = await writes.remove(
      target.id,
      target.revision
        ? () => deleteRule(target.id, target.revision ?? 0)
        : undefined,
    );
    if (removed) onRemoved();
  }

  return {
    pending: writes.pending,
    add: writes.add,
    notice: writes.notice,
    failure: writes.failure,
    reloads: writes.reloads,
    busy: writes.busy,
    setEnabled,
    switchAll,
    save,
    createDraft,
    remove,
  };
}
