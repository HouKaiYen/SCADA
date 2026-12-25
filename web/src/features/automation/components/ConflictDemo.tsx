import { useState } from 'react';
import {
  currentCommand,
  resolveCommands,
  type CommandSource,
  type ControlCommand,
} from '../model/conflict';
import { scenarios, scenarioTime } from '../model/conflict-scenarios';
import { clock, commandBy } from '../model/conflict-text';
import { ConflictHistory } from './ConflictHistory';
import { ConflictSendForm } from './ConflictSendForm';

/** 控制衝突示範：手動、排程、連動控制同一點位時，以最後一次為準。 */
export function ConflictDemo() {
  const [scenarioId, setScenarioId] = useState(scenarios[0].id);
  const scenario = scenarios.find((item) => item.id === scenarioId)!;
  const [commands, setCommands] = useState<readonly ControlCommand[]>(
    scenario.commands,
  );
  const [value, setValue] = useState(scenario.values[0].value);

  const text = (v: number) =>
    scenario.values.find((item) => item.value === v)?.text ?? String(v);
  const resolved = resolveCommands(commands);
  const current = currentCommand(commands);
  function choose(next: string) {
    const item = scenarios.find((scenarioItem) => scenarioItem.id === next)!;
    setScenarioId(next);
    setCommands(item.commands);
    setValue(item.values[0].value);
  }

  function send({
    source,
    actor,
    after,
  }: {
    source: CommandSource;
    actor: string;
    after: number;
  }) {
    const last = currentCommand(commands);
    const at = (last?.at ?? scenarioTime('09:00:00')) + after * 1000;
    setCommands([
      ...commands,
      {
        id: crypto.randomUUID(),
        at,
        order: commands.length + 1,
        source,
        actor,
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
            最後由{commandBy(current)}於 {clock(current.at)} 變更
          </span>
        )}
      </div>

      <ConflictHistory resolved={resolved} text={text} />

      <ConflictSendForm
        values={scenario.values}
        value={value}
        onValueChange={setValue}
        onSend={send}
        onReset={() => setCommands(scenario.commands)}
      />
    </section>
  );
}
