import { builtInTemplates } from '../model/built-in-templates';
import type { DeviceTemplate } from '../model/device-template';
import type { OwnTemplate } from '../model/template-library';

/** 選擇內建或自製的設定檔；空白選項的意義由使用端說明。 */
export function TemplateSelect({
  value,
  own,
  protocol,
  empty,
  onChoose,
}: {
  value: string;
  own: readonly OwnTemplate[];
  /** 只列出這個協定的型號；省略為全部 */
  protocol?: DeviceTemplate['protocol'];
  /** 沒有選擇時的文字；提供 onChoose(undefined) 時才可選回 */
  empty: { readonly label: string; readonly disabled?: boolean };
  onChoose: (template: DeviceTemplate | undefined) => void;
}) {
  const usable = (items: readonly DeviceTemplate[]) =>
    items.filter((item) => !protocol || item.protocol === protocol);
  const groups = [
    { label: '內建', items: usable(builtInTemplates) },
    { label: '自己匯入的', items: usable(own) },
  ].filter(({ items }) => items.length > 0);
  return (
    <select
      aria-label="設備設定檔"
      value={value}
      onChange={(event) =>
        onChoose(
          groups
            .flatMap(({ items }) => items)
            .find((item) => item.id === event.target.value),
        )
      }
    >
      <option value="" disabled={empty.disabled}>
        {empty.label}
      </option>
      {groups.map(({ label, items }) => (
        <optgroup key={label} label={label}>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
