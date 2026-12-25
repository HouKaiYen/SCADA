import { useId, useState } from 'react';
import { sourceNames, type CommandSource } from '../model/conflict';
import { defaultActor } from '../model/conflict-scenarios';

/** 自己再送出一筆控制。 */
export function ConflictSendForm({
  values,
  value,
  onValueChange,
  onSend,
  onReset,
}: {
  values: readonly { value: number; text: string }[];
  value: number;
  onValueChange: (value: number) => void;
  onSend: (request: {
    source: CommandSource;
    actor: string;
    /** 距上一筆的秒數 */
    after: number;
  }) => void;
  onReset: () => void;
}) {
  const id = useId();
  const [source, setSource] = useState<CommandSource>('manual');
  const [actor, setActor] = useState(defaultActor.manual);
  const [after, setAfter] = useState(10);
  const send = () =>
    onSend({ source, actor: actor.trim() || defaultActor[source], after });
  return (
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
          onChange={(event) => onValueChange(Number(event.target.value))}
        >
          {values.map((item) => (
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
      <button type="button" onClick={onReset}>
        重設情境
      </button>
    </fieldset>
  );
}
