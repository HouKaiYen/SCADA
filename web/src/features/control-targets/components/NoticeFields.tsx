import { useId } from 'react';
import { alarmLevels } from '@/features/alarms';
import type { AlarmLevel } from '@/features/equipment';

export type NoticeValue = { level: AlarmLevel | null; text: string };

/** 警報／紀錄：產生某等級的警報（標示由連動觸發），或只寫入操作紀錄。 */
export function NoticeFields({
  value,
  onChange,
}: {
  value: NoticeValue;
  onChange: (next: NoticeValue) => void;
}) {
  const id = useId();
  return (
    <>
      <span className="rule-field">
        <label htmlFor={`${id}-level`}>方式</label>
        <select
          id={`${id}-level`}
          value={value.level ?? ''}
          onChange={(event) =>
            onChange({
              ...value,
              level: (event.target.value || null) as AlarmLevel | null,
            })
          }
        >
          {alarmLevels.map((level) => (
            <option key={level} value={level}>
              產生{level}警報
            </option>
          ))}
          <option value="">只寫操作紀錄</option>
        </select>
      </span>
      <span className="rule-field rule-field--labeled rule-field--grow">
        <label htmlFor={`${id}-text`}>說明</label>
        <input
          id={`${id}-text`}
          value={value.text}
          placeholder="例如：3F 火警，空調已停止"
          onChange={(event) => onChange({ ...value, text: event.target.value })}
        />
      </span>
    </>
  );
}
