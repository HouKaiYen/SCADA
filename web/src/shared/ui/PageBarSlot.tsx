import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** 頁首導覽列中預留給頁面內容的插槽元素。 */
export const PageBarSlotContext = createContext<HTMLElement | null>(null);

/** 把子元素放進頁首導覽列；沒有插槽時（例如不在工作區版型內）直接就地顯示。 */
export function PageBarPortal({ children }: { children: ReactNode }) {
  const slot = useContext(PageBarSlotContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
