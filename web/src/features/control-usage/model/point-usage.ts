import type { RuleGraph } from '@/features/automation';
import { currentRules, type AutomationRule } from '@/features/automation';
import type { ScheduleDefinition } from '@/features/schedules';
import { currentSchedules, type Schedule } from '@/features/schedules';

/**
 * 點位被哪些排程與連動使用：
 * control＝作為控制對象；arming＝其警報開關作為控制對象；any＝任何引用（含連動的輸入），刪除點位時使用。
 */
export type UsageKind = 'control' | 'arming' | 'any';

export type PointUsage = {
  readonly schedules: readonly string[];
  readonly rules: readonly string[];
};

const scheduleUses = (
  definition: ScheduleDefinition | undefined,
  pointId: string,
  kind: UsageKind,
) =>
  !!definition &&
  definition.targets.some(
    (target) =>
      target.pointId === pointId &&
      (kind === 'any' || target.arming === (kind === 'arming')),
  );

const ruleUses = (
  graph: RuleGraph | undefined,
  pointId: string,
  kind: UsageKind,
) =>
  !!graph &&
  graph.nodes.some(({ config }) => {
    if (config.kind === 'action')
      return (
        config.pointId === pointId &&
        (kind === 'any' || config.arming === (kind === 'arming'))
      );
    if (kind !== 'any') return false;
    if (config.kind === 'point') return config.pointId === pointId;
    // 點位警報的 key 為點位 id，多狀態點位為 [點位 id, 代碼]
    if (config.kind === 'alarm' && config.source === 'point')
      return (
        config.id === pointId ||
        config.id.startsWith(`[${JSON.stringify(pointId)},`)
      );
    return false;
  });

export function pointUsage(
  pointId: string,
  kind: UsageKind,
  schedules: readonly Pick<
    Schedule,
    'name' | 'draft' | 'published'
  >[] = currentSchedules(),
  rules: readonly AutomationRule[] = currentRules(),
): PointUsage {
  return {
    schedules: schedules
      .filter(
        ({ draft, published }) =>
          scheduleUses(draft, pointId, kind) ||
          scheduleUses(published, pointId, kind),
      )
      .map(({ name }) => name),
    rules: rules
      .filter(
        ({ draft, published }) =>
          ruleUses(draft, pointId, kind) || ruleUses(published, pointId, kind),
      )
      .map(({ name }) => name),
  };
}

export const isUsed = (usage: PointUsage) =>
  usage.schedules.length + usage.rules.length > 0;

/** 確認訊息中說明受影響的排程與連動；沒有引用時為空字串。 */
export function usageText(usage: PointUsage, action: string) {
  if (!isUsed(usage)) return '';
  const names = [
    ...usage.schedules.map((name) => `排程「${name}」`),
    ...usage.rules.map((name) => `連動「${name}」`),
  ].join('、');
  return `此點位被${names}使用。${action}後，這些排程與連動中的此對象會標示「對象無效」且不執行（其他對象照常執行）。`;
}
