import {
  stateAlarmTexts,
  type PlaceInfo,
} from '@/features/equipment/model/alarm-defaults';
import { comboValueLabel } from '@/features/equipment/model/bit-combo';
import { codeLabel } from '@/features/equipment/model/code-radix';
import { radixOf } from '@/features/equipment/model/point-decoding';
import {
  type AlarmLevel,
  type CodeState,
  type Point,
} from '@/features/equipment/model/equipment';
import { levels } from '@/features/equipment/model/point-shared';
import { nameOrUnnamed } from '@/shared/lib';

/** 多狀態點位的警報：各代碼分別設定等級，警報文字依觸發的代碼產生。 */
export function StateAlarmFields({
  point,
  states,
  place,
  onChange,
}: {
  point: Point;
  states: readonly CodeState[];
  place: PlaceInfo;
  onChange: (states: CodeState[]) => void;
}) {
  const texts = stateAlarmTexts(point, place);
  return (
    <>
      <div className="pair-states">
        {states.map((row) => (
          <label key={row.code} className="pair-state">
            <span>
              <code>
                {point.decode.kind === 'bitCombo'
                  ? comboValueLabel(row.code)
                  : codeLabel(row.code, radixOf(point.decode))}
              </code>
              {nameOrUnnamed(row.text)}
            </span>
            <select
              aria-label={`代碼 ${row.code} 警報等級`}
              value={row.level ?? ''}
              onChange={(event) =>
                onChange(
                  states.map((item) =>
                    item.code === row.code
                      ? {
                          ...item,
                          level:
                            (event.target.value as AlarmLevel) || undefined,
                        }
                      : item,
                  ),
                )
              }
            >
              <option value="">不警報</option>
              {levels.map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="hint">
        警報時顯示：
        {texts.length ? (
          <ul className="pair-alarm-texts">
            {texts.map((item) => (
              <li key={item.code}>
                <strong>{item.text}</strong>
              </li>
            ))}
          </ul>
        ) : (
          '（尚未設定警報等級）'
        )}
      </div>
    </>
  );
}
