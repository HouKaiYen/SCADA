/** 控制衝突示範的情境資料。 */
import type { CommandSource, ControlCommand } from './conflict';

type Scenario = {
  readonly id: string;
  readonly title: string;
  readonly target: string;
  readonly values: readonly { value: number; text: string }[];
  readonly description: string;
  readonly commands: readonly ControlCommand[];
};

const runStop = [
  { value: 1, text: '啟動' },
  { value: 0, text: '停止' },
];
const onOff = [
  { value: 1, text: '開' },
  { value: 0, text: '關' },
];

export const scenarioTime = (text: string) =>
  new Date(`2026-12-15T${text}`).getTime();

export const scenarios: readonly Scenario[] = [
  {
    id: 'manual-then-rule',
    title: '手動後被連動覆蓋',
    target: '空調箱 AHU-01－啟停',
    values: runStop,
    description: '操作員剛手動啟動空調，20 秒後火警連動成立，把空調停止。',
    commands: [
      {
        id: 'a1',
        at: scenarioTime('09:00:00'),
        order: 1,
        source: 'manual',
        actor: '王小明',
        value: 1,
      },
      {
        id: 'a2',
        at: scenarioTime('09:00:20'),
        order: 2,
        source: 'rule',
        actor: '火警停空調',
        value: 0,
        note: '成立時',
      },
    ],
  },
  {
    id: 'same-time',
    title: '排程與連動同時',
    target: '空調箱 AHU-01－啟停',
    values: runStop,
    description:
      '18:00 排程要啟動空調，同一秒火警連動要停止；依系統受理的先後，後受理的為準。',
    commands: [
      {
        id: 'b1',
        at: scenarioTime('18:00:00'),
        order: 1,
        source: 'schedule',
        actor: '空調夜間運轉',
        value: 1,
      },
      {
        id: 'b2',
        at: scenarioTime('18:00:00'),
        order: 2,
        source: 'rule',
        actor: '火警停空調',
        value: 0,
        note: '成立時',
      },
    ],
  },
  {
    id: 'release-overrides-manual',
    title: '連動解除時蓋掉手動',
    target: '公共照明 L-3F－迴路 1 開關',
    values: onOff,
    description:
      '有人時連動開燈；管理員手動關燈後，人離開，連動的「解除時：關」照樣送出（值相同不影響）；再次有人時又開燈，蓋掉手動的關。',
    commands: [
      {
        id: 'c1',
        at: scenarioTime('20:00:05'),
        order: 1,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 1,
        note: '成立時',
      },
      {
        id: 'c2',
        at: scenarioTime('20:01:00'),
        order: 2,
        source: 'manual',
        actor: '管理員',
        value: 0,
      },
      {
        id: 'c3',
        at: scenarioTime('20:03:00'),
        order: 3,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 0,
        note: '解除時',
      },
      {
        id: 'c4',
        at: scenarioTime('20:04:10'),
        order: 4,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 1,
        note: '成立時',
      },
    ],
  },
];

export const defaultActor: Record<CommandSource, string> = {
  manual: '王小明',
  schedule: '空調夜間運轉',
  rule: '火警停空調',
};
