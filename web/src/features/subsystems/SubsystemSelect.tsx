import type { ComponentProps } from 'react';
import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { subsystemIcon } from './subsystem-icons';
import './subsystem-select.css';

/** 附圖示的子系統選單；不支援自訂選單的瀏覽器只顯示文字。 */
export function SubsystemSelect({
  items,
  allLabel,
  value,
  onSelect,
  ...props
}: {
  items: readonly { readonly id: string; readonly name: string }[];
  /** 提供時第一項為「全部」，值為 all */
  allLabel?: string;
  value: string;
  onSelect: (id: string) => void;
} & Omit<ComponentProps<'select'>, 'onChange' | 'onSelect' | 'value'>) {
  const current = items.find(({ id }) => id === value);
  return (
    <select
      {...props}
      className="subsystem-select"
      value={value}
      onChange={(event) => onSelect(event.target.value)}
    >
      <button type="button">
        {current && <EquipmentIcon kind={subsystemIcon(current.id)} />}
        <span>{current?.name ?? allLabel}</span>
      </button>
      {allLabel && <option value="all">{allLabel}</option>}
      {items.map(({ id, name }) => (
        <option key={id} value={id}>
          <EquipmentIcon kind={subsystemIcon(id)} />
          {name}
        </option>
      ))}
    </select>
  );
}
