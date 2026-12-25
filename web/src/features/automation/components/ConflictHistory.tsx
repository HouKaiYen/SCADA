import {
  quicklyOverridden,
  sourceNames,
  type ResolvedCommand,
} from '../model/conflict';
import { clock, commandBy } from '../model/conflict-text';

/** 受理紀錄與各筆結果。 */
export function ConflictHistory({
  resolved,
  text,
}: {
  resolved: readonly ResolvedCommand[];
  /** 寫入值的顯示文字 */
  text: (value: number) => string;
}) {
  return (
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
                <small className="conflict-demo__same">同一秒，較晚受理</small>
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
                  {commandBy(command.overriddenBy)}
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
  );
}
