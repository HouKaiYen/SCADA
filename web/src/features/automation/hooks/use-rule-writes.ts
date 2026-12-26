import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { currentActor } from '@/features/auth';
import { confirmAction } from '@/shared/ui';
import {
  automationSwitchQuery,
  deleteRule,
  isStale,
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
  const client = useQueryClient();
  const [pending, setPending] = useState<readonly AutomationRule[]>([]);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<{ id: string; text: string }>();
  // 他人改過的規則重新讀取後，編輯畫面整個換成伺服器的內容
  const [reloads, setReloads] = useState(0);
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      Promise.all(
        [
          rulesQuery.queryKey,
          automationSwitchQuery.queryKey,
          ['operation-log'],
          ['control-targets'],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });

  /** 送出寫入；失敗時在該規則旁顯示原因，並回傳錯誤 */
  async function send(id: string, action: () => Promise<unknown>) {
    setFailure(undefined);
    setNotice('');
    try {
      await write.mutateAsync(action);
      return undefined;
    } catch (error) {
      setFailure({ id, text: ruleFailure(error) });
      if (isStale(error)) {
        setPending((items) => items.filter((item) => item.id !== id));
        setReloads((count) => count + 1);
      }
      return { error };
    } finally {
      // 已存到伺服器的新規則改由清單提供
      const saved = client.getQueryData(rulesQuery.queryKey) ?? [];
      setPending((items) =>
        items.filter(({ id }) => !saved.some((item) => item.id === id)),
      );
    }
  }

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
    if (target.revision) {
      const failed = await send(target.id, () =>
        deleteRule(target.id, target.revision ?? 0),
      );
      if (failed) return;
    }
    setPending((items) => items.filter((item) => item.id !== target.id));
    onRemoved();
  }

  return {
    pending,
    add: (next: AutomationRule) => setPending((items) => [...items, next]),
    notice,
    failure,
    reloads,
    busy: write.isPending,
    setEnabled,
    switchAll,
    save,
    createDraft,
    remove,
  };
}
