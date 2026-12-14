import { useId, useRef } from 'react';
import type { IconKind } from '../../shared/floor-plan/types';
import { EquipmentIcon } from '../../shared/ui/EquipmentIcon';
import { binaryLook, iconLabel, iconSections } from './icons';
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

/** 圖示選擇：顯示目前圖示，點選後以浮動視窗挑選。 */
export function IconPicker({
  label,
  value,
  fallback,
  onChange,
  compact = false,
}: {
  label: string;
  /** 只顯示圖示（例如代碼表的每一列），名稱放在提示文字 */
  compact?: boolean;
  value?: IconKind;
  /** 未指定時使用的預設圖示 */
  fallback?: IconKind;
  onChange: (kind: IconKind | undefined) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const shown = value ?? fallback ?? 'normal';
  const text = value ? iconLabel(value) : `預設（${iconLabel(shown)}）`;

  function open() {
    dialog.current?.showModal();
    dialog.current
      ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
      ?.focus();
  }

  function choose(kind: IconKind | undefined) {
    onChange(kind);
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
        <EquipmentIcon kind={shown} />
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
                {section.name} <small>{section.hint}</small>
              </h4>
              {section.groups.map((group) => (
                <div key={group.name} className="icon-group">
                  <strong>{group.name}</strong>
                  <div className="icon-grid">
                    {group.icons.map((item) => (
                      <button
                        key={item.kind}
                        type="button"
                        className="icon-option"
                        aria-pressed={value === item.kind}
                        onClick={() => choose(item.kind)}
                      >
                        <OptionIcon kind={item.kind} />
                        <small>{item.label}</small>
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
