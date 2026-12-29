import type { KeyboardEvent, ReactNode } from 'react';
import './segmented-tabs.css';

/** 全站共用的切換列：一排按鈕選其中一個；再次點選目前選項也會通知。 */
export function SegmentedTabs<T extends string | number>({
  label,
  options,
  value,
  onChange,
  tabs,
  disabled,
  small,
}: {
  /** 整排的無障礙名稱 */
  label: string;
  options: readonly { readonly value: T; readonly label: ReactNode }[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** 用來切換下方內容區：以分頁讀出，並可用左右鍵切換 */
  tabs?: boolean;
  disabled?: boolean;
  /** 工程區精簡工具列使用的小尺寸 */
  small?: boolean;
}) {
  // 分頁只佔一個 Tab 停留點；沒有選取時停在第一個
  const current = Math.max(
    options.findIndex((option) => option.value === value),
    0,
  );
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + options.length) % options.length;
    const buttons = event.currentTarget.parentElement!.children;
    (buttons[next] as HTMLButtonElement).focus();
    onChange(options[next]!.value);
  };
  return (
    <div
      className="segmented"
      data-small={small || undefined}
      role={tabs ? 'tablist' : 'group'}
      aria-label={label}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(option.value)}
            {...(tabs
              ? {
                  role: 'tab',
                  'aria-selected': selected,
                  tabIndex: index === current ? 0 : -1,
                  onKeyDown: (event) => move(event, index),
                }
              : { 'aria-pressed': selected })}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
