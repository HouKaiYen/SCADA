import { useEffect, useRef, type KeyboardEvent } from 'react';
import { groupOfKind, nodePalette, shortKindName } from '../model/rule-catalog';
import type { NodeKind } from '../model/rule-graph';

/** 拉線到畫布空白處時跳出的選單：選後面要接的節點。 */
export function WireMenu({
  x,
  y,
  boardWidth,
  boardHeight,
  kinds,
  onPick,
  onClose,
}: {
  /** 放開的位置（畫布像素） */
  x: number;
  y: number;
  boardWidth: number;
  boardHeight: number;
  kinds: readonly NodeKind[];
  onPick: (kind: NodeKind) => void;
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  useEffect(() => {
    const element = menu.current;
    element?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    element?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    // 節點會攔下冒泡的 pointerdown，用捕獲階段才能在點到節點時也關閉
    const onPointerDown = (event: PointerEvent) => {
      if (!element?.contains(event.target as Node)) closeRef.current();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, []);

  function onKeyDown(event: KeyboardEvent) {
    // 畫布的 Delete 會刪除選取的節點，選單開啟時不往外傳
    event.stopPropagation();
    if (event.key === 'Escape') return onClose();
    const step =
      event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const items = [
      ...menu.current!.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ];
    const at = items.indexOf(document.activeElement as HTMLElement);
    items[(at + step + items.length) % items.length].focus();
  }

  return (
    <div
      ref={menu}
      role="menu"
      aria-label="選擇要接的節點"
      className="wire-menu"
      // 靠右或靠下時往左、往上展開，避免超出畫布
      style={{
        ...(x > boardWidth / 2 ? { right: boardWidth - x } : { left: x }),
        ...(y > boardHeight / 2 ? { bottom: boardHeight - y } : { top: y }),
      }}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
    >
      {nodePalette
        .map((group) => ({
          ...group,
          kinds: group.kinds.filter((kind) => kinds.includes(kind)),
        }))
        .filter((group) => group.kinds.length > 0)
        .map((group) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            data-group={groupOfKind(group.kinds[0])}
          >
            <small aria-hidden="true">{group.label}</small>
            {group.kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => onPick(kind)}
              >
                {shortKindName(kind)}
              </button>
            ))}
          </div>
        ))}
    </div>
  );
}
