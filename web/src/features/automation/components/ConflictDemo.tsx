import { useId, useState } from 'react';
import {
  currentCommand,
  quicklyOverridden,
  resolveCommands,
  sourceNames,
  type CommandSource,
  type ControlCommand,
} from '../model/conflict';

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

const time = (text: string) => new Date(`2026-12-15T${text}`).getTime();

const scenarios: readonly Scenario[] = [
  {
    id: 'manual-then-rule',
    title: '手動後被連動覆蓋',
    target: '空調箱 AHU-01－啟停',
    values: runStop,
    description: '操作員剛手動啟動空調，20 秒後火警連動成立，把空調停止。',
    commands: [
      {
        id: 'a1',
        at: time('09:00:00'),
        order: 1,
        source: 'manual',
        actor: '王小明',
        value: 1,
      },
      {
        id: 'a2',
        at: time('09:00:20'),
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
        at: time('18:00:00'),
        order: 1,
        source: 'schedule',
        actor: '空調夜間運轉',
        value: 1,
      },
      {
        id: 'b2',
        at: time('18:00:00'),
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
        at: time('20:00:05'),
        order: 1,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 1,
        note: '成立時',
      },
      {
        id: 'c2',
        at: time('20:01:00'),
        order: 2,
        source: 'manual',
        actor: '管理員',
        value: 0,
      },
      {
        id: 'c3',
        at: time('20:03:00'),
        order: 3,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 0,
        note: '解除時',
      },
      {
        id: 'c4',
        at: time('20:04:10'),
        order: 4,
        source: 'rule',
        actor: '下班有人開走廊燈',
        value: 1,
        note: '成立時',
      },
    ],
  },
];

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('zh-TW', { hour12: false });

const defaultActor: Record<CommandSource, string> = {
  manual: '王小明',
  schedule: '空調夜間運轉',
  rule: '火警停空調',
};

/** 控制衝突示範：手動、排程、連動控制同一點位時，以最後一次為準。 */
export function ConflictDemo() {
  const id = useId();
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const scenario = scenarios.find((item) => item.id === scenarioId)!;
  const [commands, setCommands] = useState<readonly ControlCommand[]>(
    scenario.commands,
  );
  const [source, setSource] = useState<CommandSource>('manual');
  const [actor, setActor] = useState(defaultActor.manual);
  const [value, setValue] = useState(scenario.values[0].value);
  const [after, setAfter] = useState(10);

  const text = (v: number) =>
    scenario.values.find((item) => item.value === v)?.text ?? String(v);
  const resolved = resolveCommands(commands);
  const current = currentCommand(commands);
  const who = (command: ControlCommand) =>
    `${sourceNames[command.source]}「${command.actor}」${command.note ? `（${command.note}）` : ''}`;

  function choose(next: string) {
    const item = scenarios.find((scenarioItem) => scenarioItem.id === next)!;
    setScenarioId(next);
    setCommands(item.commands);
    setValue(item.values[0].value);
  }

  function send() {
    const last = currentCommand(commands);
    const at = (last?.at ?? time('09:00:00')) + after * 1000;
    setCommands([
      ...commands,
      {
        id: crypto.randomUUID(),
        at,
        order: commands.length + 1,
        source,
        actor: actor.trim() || defaultActor[source],
        value,
      },
    ]);
  }

  return (
    <section className="panel conflict-demo">
      <h2>控制衝突（示範）</h2>
      <p className="hint">
        手動、排程與連動控制同一個點位時<strong>不設優先順序</strong>
        ，依系統受理順序，<strong>最後一次為準</strong>
        ；每一筆都寫入操作紀錄，註明來源與執行者。
      </p>

      <div className="conflict-demo__scenarios" role="group" aria-label="情境">
        {scenarios.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === scenarioId}
            onClick={() => choose(item.id)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <p className="conflict-demo__description">{scenario.description}</p>

      <div className="conflict-demo__current" aria-live="polite">
        <small>{scenario.target} 目前</small>
        <strong>{current ? text(current.value) : '—'}</strong>
        {current && (
          <span>
            最後由{who(current)}於 {clock(current.at)} 變更
          </span>
        )}
      </div>

      <table className="automation__table conflict-demo__table">
        <thead>
          <tr>
            <th scope="col">受理時間</th>
            <th scope="col">來源</th>
            <th scope="col">動作</th>
            <th scope="col">結果</th>
          </tr>
        </thead>
        <tbody>
          {resolved.map((command, index) => (
            <tr
              key={command.id}
              data-current={!command.overriddenBy || undefined}
            >
              <td>
                {clock(command.at)}
                {index > 0 && resolved[index - 1].at === command.at && (
                  <small className="conflict-demo__same">
                    同一秒，較晚受理
                  </small>
                )}
              </td>
              <td>
                <span
                  className="conflict-demo__source"
                  data-source={command.source}
                >
                  {sourceNames[command.source]}
                </span>{' '}
                {command.actor}
                {command.note && <small>（{command.note}）</small>}
              </td>
              <td>{text(command.value)}</td>
              <td>
                {command.overriddenBy ? (
                  <>
                    已執行，{clock(command.overriddenBy.at)} 被
                    {who(command.overriddenBy)}
                    {command.overriddenBy.value === command.value
                      ? '再次送出相同值'
                      : '覆蓋'}
                    {quicklyOverridden(command, 60) && (
                      <small className="conflict-demo__warn">
                        手動操作{' '}
                        {Math.round(
                          (command.overriddenBy.at - command.at) / 1000,
                        )}{' '}
                        秒後就被自動控制改掉
                      </small>
                    )}
                  </>
                ) : (
                  <strong>目前值</strong>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <fieldset className="conflict-demo__send">
        <legend>自己試：再送出一筆</legend>
        <span className="rule-field">
          <label htmlFor={`${id}-source`}>來源</label>
          <select
            id={`${id}-source`}
            value={source}
            onChange={(event) => {
              const next = event.target.value as CommandSource;
              setSource(next);
              setActor(defaultActor[next]);
            }}
          >
            {(['manual', 'schedule', 'rule'] as const).map((item) => (
              <option key={item} value={item}>
                {sourceNames[item]}
              </option>
            ))}
          </select>
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-actor`}>
            {source === 'manual'
              ? '操作人'
              : source === 'schedule'
                ? '排程名稱'
                : '規則名稱'}
          </label>
          <input
            id={`${id}-actor`}
            value={actor}
            onChange={(event) => setActor(event.target.value)}
          />
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-value`}>動作</label>
          <select
            id={`${id}-value`}
            value={value}
            onChange={(event) => setValue(Number(event.target.value))}
          >
            {scenario.values.map((item) => (
              <option key={item.value} value={item.value}>
                {item.text}
              </option>
            ))}
          </select>
        </span>
        <span className="rule-field">
          <label htmlFor={`${id}-after`}>距上一筆</label>
          <span className="rule-field__inline">
            <input
              id={`${id}-after`}
              type="number"
              min={0}
              value={after}
              onChange={(event) =>
                setAfter(Math.max(0, Number(event.target.value) || 0))
              }
            />
            秒（0＝同一秒）
          </span>
        </span>
        <button type="button" className="primary" onClick={send}>
          送出
        </button>
        <button type="button" onClick={() => setCommands(scenario.commands)}>
          重設情境
        </button>
      </fieldset>
    </section>
  );
}
