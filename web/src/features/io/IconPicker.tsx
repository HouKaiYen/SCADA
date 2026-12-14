import { useId, useRef } from 'react';
import type { IconKind, IconState } from '../../shared/floor-plan/types';
import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { binaryLook, iconLabel, iconSections, lookLabel } from './icons';
import './io.css';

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

/** 圖示選擇：顯示目前圖示，點選後以浮動視窗挑選。 */
export function IconPicker({
  label,
  value,
  fallback,
  onChange,
  compact = false,
  state,
  splitStates = false,
}: {
  label: string;
  /** 只顯示圖示（例如代碼表的每一列），名稱放在提示文字 */
  compact?: boolean;
  value?: IconKind;
  /** 未指定時使用的預設圖示 */
  fallback?: IconKind;
  /** splitStates 時第二個參數為所選的外觀（例如停止或運轉） */
  onChange: (kind: IconKind | undefined, state?: IconState) => void;
  /** 目前所選的外觀 */
  state?: IconState;
  /** 雙狀態圖示拆成兩個選項（停止外觀、運轉外觀）各自選擇，用於代碼的圖示 */
  splitStates?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const shown = value ?? fallback ?? 'normal';
  const look = value && state ? lookLabel(value, state) : '';
  const text = value
    ? `${iconLabel(value)}${look ? `（${look}）` : ''}`
    : `預設（${iconLabel(shown)}）`;

  function open() {
    dialog.current?.showModal();
    dialog.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus();
  }

  function choose(kind: IconKind | undefined, chosen?: IconState) {
    onChange(kind, chosen);
    dialog.current?.close();
  }

  return (
    <div className="icon-picker" data-compact={compact || undefined}>
      <span className="icon-picker-label">{label}</span>
      <button
        type="button"
        className="icon-picker-current"
        aria-haspopup="dialog"
        aria-label={`${label}：${text}，點選以更換`}
        title={compact ? text : undefined}
        onClick={open}
      >
        <EquipmentIcon kind={shown} state={value ? state : undefined} />
        <span>{text}</span>
      </button>

      <dialog
        ref={dialog}
        className="icon-dialog"
        aria-labelledby={titleId}
        onClick={(event) => {
          // 點選背景（dialog 本身）時關閉
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="icon-dialog-body">
          <header className="icon-dialog-head">
            <h3 id={titleId}>選擇{label}</h3>
            <button type="button" onClick={() => dialog.current?.close()}>
              關閉
            </button>
          </header>
          {fallback && (
            <div className="icon-group">
              <strong>預設</strong>
              <div className="icon-grid">
                <button
                  type="button"
                  className="icon-option"
                  aria-pressed={value === undefined}
                  onClick={() => choose(undefined)}
                >
                  <EquipmentIcon kind={fallback} />
                  <small>預設（{iconLabel(fallback)}）</small>
                </button>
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
                        <button
                          key={option.key}
                          type="button"
                          className="icon-option"
                          aria-pressed={
                            value === option.kind &&
                            (state ?? undefined) === option.state
                          }
                          onClick={() => choose(option.kind, option.state)}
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
                        </button>
                      ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
      </dialog>
    </div>
  );
}
