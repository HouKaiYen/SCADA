import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './date-fields.css';

type Choose = (value: string, keepOpen?: boolean) => void;

export type FieldProps = {
  value: string;
  onChange: (value: string) => void;
  id?: string;
  'aria-label'?: string;
  disabled?: boolean;
  readOnly?: boolean;
};

/**
 * 日期、月份與時間共用的欄位：可直接輸入，點一下在欄位旁開啟選擇視窗。
 * 輸入完整才送出；離開欄位時補齊寫法，無法辨識則還原。
 */
export function PickerField({
  value,
  onChange,
  text,
  parse,
  complete,
  clearable = false,
  placeholder,
  panelLabel,
  icon,
  panel,
  ...field
}: FieldProps & {
  /** 欄位顯示的文字 */
  text: string;
  parse: (text: string) => string | undefined;
  /** 輸入到一半不送出，符合才算輸入完整 */
  complete: RegExp;
  clearable?: boolean;
  placeholder: string;
  panelLabel: string;
  icon: ReactNode;
  panel: (choose: Choose) => ReactNode;
}) {
  const panelId = useId();
  const input = useRef<HTMLInputElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<string>();
  const [host, setHost] = useState<Element>();
  const editable = !field.disabled && !field.readOnly;

  const close = () => setHost(undefined);
  // 視窗放在最上層；欄位在對話框內時要留在同一個對話框
  const open = () => {
    if (editable) setHost(input.current?.closest('dialog') ?? document.body);
  };

  useLayoutEffect(() => {
    const field = input.current;
    const box = popup.current;
    if (!host || !field || !box) return;
    const at = field.getBoundingClientRect();
    const below = at.bottom + 4;
    const fits = below + box.offsetHeight <= window.innerHeight - 8;
    const top = fits ? below : Math.max(8, at.top - 4 - box.offsetHeight);
    const left = Math.min(at.left, window.innerWidth - box.offsetWidth - 8);
    box.style.top = `${top}px`;
    box.style.left = `${Math.max(8, left)}px`;
  }, [host]);

  useEffect(() => {
    if (!host) return;
    const leave = (event: Event) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (popup.current?.contains(target) ||
          (event.type !== 'scroll' && input.current?.contains(target)))
      )
        return;
      setHost(undefined);
    };
    const events = ['pointerdown', 'scroll', 'resize'] as const;
    for (const name of events) window.addEventListener(name, leave, true);
    return () => {
      for (const name of events) window.removeEventListener(name, leave, true);
    };
  }, [host]);

  function type(next: string) {
    const parsed = complete.test(next) ? parse(next) : undefined;
    if (parsed === undefined && !(clearable && next === '')) {
      setDraft(next);
      return;
    }
    setDraft(undefined);
    if ((parsed ?? '') !== value) onChange(parsed ?? '');
  }
  function settle() {
    if (draft === undefined) return;
    setDraft(undefined);
    const parsed = parse(draft);
    if (parsed !== undefined && parsed !== value) onChange(parsed);
  }
  function choose(next: string, keepOpen = false) {
    setDraft(undefined);
    if (next !== value) onChange(next);
    if (keepOpen) return;
    input.current?.focus();
    close();
  }
  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape' && host) {
      // 只關閉選擇視窗，不連同外層的對話框一起關閉
      event.preventDefault();
      event.stopPropagation();
      input.current?.focus();
      close();
    }
    if (event.target !== input.current) return;
    if (event.key === 'Enter' && draft !== undefined) {
      event.preventDefault();
      settle();
      close();
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!host) open();
      else
        (
          popup.current?.querySelector<HTMLElement>('[data-current]') ??
          popup.current?.querySelector<HTMLElement>('button:enabled')
        )?.focus();
    }
  }
  function onBlur(event: FocusEvent) {
    const next = event.relatedTarget;
    if (event.target === input.current) settle();
    if (
      next instanceof Node &&
      !popup.current?.contains(next) &&
      next !== input.current
    )
      close();
  }

  return (
    <span className="date-field" onKeyDown={onKeyDown} onBlur={onBlur}>
      <input
        {...field}
        ref={input}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        aria-haspopup="dialog"
        aria-expanded={!!host}
        aria-controls={host ? panelId : undefined}
        value={draft ?? text}
        onChange={(event) => type(event.target.value)}
        onClick={open}
      />
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {icon}
      </svg>
      {host &&
        createPortal(
          <div
            ref={popup}
            id={panelId}
            className="date-popup"
            role="dialog"
            aria-label={panelLabel}
            // 以滑鼠操作時焦點留在欄位
            onMouseDown={(event) => event.preventDefault()}
          >
            <Panel render={panel} choose={choose} />
          </div>,
          host,
        )}
    </span>
  );
}

function Panel({
  render,
  choose,
}: {
  render: (choose: Choose) => ReactNode;
  choose: Choose;
}) {
  return render(choose);
}
