import {
  controlFailure,
  controlPoint,
  type EquipmentData,
} from '@/features/equipment';
import type { ControlTargetCatalog } from '@/features/control-targets';
import {
  buttonIdOf,
  buttonTargetId,
  groupIdOf,
  groupMembers,
  loadButtonStates,
  loadControlGroups,
  saveButtonState,
  type VirtualButton,
} from '@/features/virtual-buttons';
import type { AutomationRule } from '../api/rule-store';
import { demoInputs, evaluateTrial } from '../components/TrialSection';
import { dispatches, type RuleGraph } from './rule-graph';

/**
 * 【畫面範例】按下虛擬按鍵：找出以這顆按鍵為輸入、已發布且啟用的連動，
 * 比較按下前後各動作是否成立，送出由不成立變成立（或反之）的動作。
 * 正式版由後端執行連動並回報結果。
 */
export type DeviceResult = {
  readonly device: string;
  readonly target: string;
  readonly ok: boolean;
  readonly reason?: string;
};

export type PressResult = {
  readonly title: string;
  readonly rules: readonly string[];
  readonly results: readonly DeviceResult[];
};

const usesButton = (graph: RuleGraph, targetId: string) =>
  graph.nodes.some(
    ({ config }) => config.kind === 'point' && config.pointId === targetId,
  );

/** 以這顆按鍵為輸入的連動規則（已發布、已啟用）。 */
export const rulesOf = (
  rules: readonly AutomationRule[],
  button: VirtualButton,
) =>
  rules.filter(
    (rule) =>
      rule.enabled &&
      rule.published &&
      usesButton(rule.published, buttonTargetId(button.id)),
  );

type Write = { pointId: string; value: number };

export async function pressButton(
  button: VirtualButton,
  context: {
    rules: readonly AutomationRule[];
    buttons: readonly VirtualButton[];
    catalog: ControlTargetCatalog;
    data: EquipmentData;
    paused: boolean;
  },
  value?: number,
  depth = 0,
): Promise<PressResult> {
  const states = loadButtonStates();
  const before = button.kind === 'switch' ? (states[button.id] ?? 0) : 0;
  const after = value ?? (button.kind === 'switch' ? (before ? 0 : 1) : 1);
  if (button.kind === 'switch') saveButtonState(button.id, after);
  const title =
    button.kind === 'switch'
      ? `「${button.name}」${after ? '開' : '關'}`
      : `「${button.name}」`;
  if (context.paused) return { title, rules: [], results: [] };

  const targetId = buttonTargetId(button.id);
  const matched = rulesOf(context.rules, button);
  const writes: { rule: string; dispatch: Write }[] = [];
  for (const rule of matched) {
    const graph = rule.published!;
    const inputs = demoInputs(context.catalog, graph);
    const was = evaluateTrial(
      graph,
      {
        ...inputs,
        points: { ...inputs.points, [targetId]: before },
      },
      {},
    );
    const now = evaluateTrial(
      graph,
      {
        ...inputs,
        points: { ...inputs.points, [targetId]: after },
      },
      {},
    );
    for (const item of dispatches(graph, was.results, now.results))
      if (!item.arming)
        writes.push({
          rule: rule.name,
          dispatch: { pointId: item.pointId, value: item.value },
        });
  }

  const results: DeviceResult[] = [];
  const settle = async (
    device: string,
    target: string,
    pointId: string,
    raw: number,
  ) => {
    try {
      await controlPoint(pointId, raw);
      results.push({ device, target, ok: true });
    } catch (error) {
      results.push({
        device,
        target,
        ok: false,
        reason: controlFailure(error),
      });
    }
  };
  await Promise.all(
    writes.map(async ({ dispatch }) => {
      const label =
        context.catalog.point(dispatch.pointId)?.label ?? dispatch.pointId;
      const groupId = groupIdOf(dispatch.pointId);
      const group = loadControlGroups().find(({ id }) => id === groupId);
      if (groupId) {
        if (!group) {
          results.push({
            device: label,
            target: '',
            ok: false,
            reason: '群組已刪除',
          });
          return;
        }
        const members = groupMembers(context.data, group);
        await Promise.all(
          members.map(({ equipment, point, toRaw, value }) =>
            settle(equipment.name, point.pointName, point.id, toRaw(value)),
          ),
        );
        return;
      }
      const chained = buttonIdOf(dispatch.pointId);
      if (chained) {
        const next = context.buttons.find(({ id }) => id === chained);
        if (!next || depth > 2) {
          results.push({
            device: label,
            target: '',
            ok: false,
            reason: '按鍵不存在或連鎖太深',
          });
          return;
        }
        const nested = await pressButton(
          next,
          context,
          dispatch.value,
          depth + 1,
        );
        results.push(...nested.results);
        return;
      }
      const point = context.data.points.find(
        ({ id }) => id === dispatch.pointId,
      );
      const equipment = context.data.equipment.find(
        ({ id }) => id === point?.equipmentId,
      );
      await settle(
        equipment?.name ?? label,
        point?.pointName ?? '',
        dispatch.pointId,
        dispatch.value,
      );
    }),
  );
  return { title, rules: matched.map(({ name }) => name), results };
}
