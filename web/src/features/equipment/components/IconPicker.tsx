import { useEffect, useRef, useState } from 'react';
import type { IconKind, IconState } from '@/shared/floor-plan';
import { Dialog, DialogClose, EquipmentIcon } from '@/shared/ui';
import { binaryLook, iconLabel, iconSections, lookLabel } from '../model/icons';
import './equipment.css';

/** 雙狀態圖示並排顯示值為 0 與 1 的外觀。 */
function OptionIcon({ kind }: { kind: IconKind }) {
  const off = binaryLook(kind, false);
  const on = binaryLook(kind, true);
  if (!off || !on) return <EquipmentIcon kind={kind} />;
  return (
    <span className="icon-option__states">
      <EquipmentIcon {...off} />
      <EquipmentIcon {...on} />
    </span>
  );
}

type PickerOption = {
  readonly key: string;
  readonly kind: IconKind;
  readonly state?: IconState;
  readonly label: string;
};

/** 一個圖示的選項；splitStates 時雙狀態圖示拆成停止、運轉兩個外觀。 */
function pickerOptions(
  item: { readonly kind: IconKind; readonly label: string },
  splitStates: boolean,
): PickerOption[] {
  const looks = splitStates
    ? ([false, true] as const).flatMap((on) => {
        const found = binaryLook(item.kind, on);
        return found ? [found] : [];
      })
    : [];
  if (looks.length !== 2)
    return [{ key: item.kind, kind: item.kind, label: item.label }];
  return looks.map((look) => ({
    key: `${item.kind}-${look.state}`,
    kind: look.kind,
    state: look.state,
    label: `${item.label}（${lookLabel(look.kind, look.state)}）`,
  }));
}

type IconChoice = {
  readonly label: string;
  readonly value?: IconKind;
  /** 未指定時使用的預設圖示 */
  readonly fallback?: IconKind;
  /** splitStates 時第二個參數為所選的外觀（例如停止或運轉） */
  readonly onChange: (kind: IconKind | undefined, state?: IconState) => void;
  /** 目前所選的外觀 */
  readonly state?: IconState;
  /** 雙狀態圖示拆成兩個選項（停止外觀、運轉外觀）各自選擇，用於代碼的圖示 */
  readonly splitStates?: boolean;
};

/** 開啟時焦點停在目前的圖示。 */
function IconDialog({
  label,
  value,
  fallback,
  onChange,
  state,
  splitStates = false,
  onClose,
}: IconChoice & { readonly onClose: () => void }) {
  const options = useRef<HTMLDivElement>(null);
  useEffect(() => {
    options.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus();
  }, []);

  return (
    <Dialog title={`選擇${label}`} closeButton onClose={onClose}>
      <div className="icon-options" ref={options}>
        {fallback && (
          <div className="icon-group">
            <strong>預設</strong>
            <div className="icon-grid">
              <DialogClose
                className="icon-option"
                aria-pressed={value === undefined}
                onClick={() => onChange(undefined)}
              >
                <EquipmentIcon kind={fallback} />
                <small>預設（{iconLabel(fallback)}）</small>
              </DialogClose>
            </div>
          </div>
        )}
        {iconSections.map((section) => (
          <section key={section.name} className="icon-section">
            <h4>
              {section.name}{' '}
              <small>
                {splitStates && section.groups === iconSections[0].groups
                  ? '每個外觀可分開選給不同代碼。'
                  : section.hint}
              </small>
            </h4>
            {section.groups.map((group) => (
              <div key={group.name} className="icon-group">
                <strong>{group.name}</strong>
                <div className="icon-grid">
                  {group.icons
                    .flatMap((item) => pickerOptions(item, splitStates))
                    .map((option) => (
                      <DialogClose
                        key={option.key}
                        className="icon-option"
                        aria-pressed={
                          value === option.kind &&
                          (state ?? undefined) === option.state
                        }
                        onClick={() => onChange(option.kind, option.state)}
                      >
                        {option.state ? (
                          <EquipmentIcon
                            kind={option.kind}
                            state={option.state}
                          />
                        ) : (
                          <OptionIcon kind={option.kind} />
                        )}
                        <small>{option.label}</small>
                      </DialogClose>
                    ))}
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

/** 圖示選擇：顯示目前圖示，點選後以浮動視窗挑選。 */
export function IconPicker({
  compact = false,
  ...choice
}: IconChoice & {
  /** 只顯示圖示（例如代碼表的每一列），名稱放在提示文字 */
  readonly compact?: boolean;
}) {
  const { label, value, fallback, state } = choice;
  const [open, setOpen] = useState(false);
  const shown = value ?? fallback ?? 'normal';
  const look = value && state ? lookLabel(value, state) : '';
  const text = value
    ? `${iconLabel(value)}${look ? `（${look}）` : ''}`
    : `預設（${iconLabel(shown)}）`;

  return (
    <div className="icon-picker" data-compact={compact || undefined}>
      <span className="icon-picker-label">{label}</span>
      <button
        type="button"
        className="icon-picker-current"
        aria-haspopup="dialog"
        aria-label={`${label}：${text}，點選以更換`}
        title={compact ? text : undefined}
        onClick={() => setOpen(true)}
      >
        <EquipmentIcon kind={shown} state={value ? state : undefined} />
        <span>{text}</span>
      </button>

      {open && <IconDialog {...choice} onClose={() => setOpen(false)} />}
    </div>
  );
}
