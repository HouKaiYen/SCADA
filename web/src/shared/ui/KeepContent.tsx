import { useState, type ReactNode } from 'react';
import './keep-content.css';

/** 換條件重新讀取時，保留上一次的內容並變淡，讀到後再換，版面不縮短再撐開。 */
export function KeepContent({
  loading,
  placeholder,
  children,
}: {
  loading: boolean;
  /** 第一次讀取、還沒有內容可保留時顯示 */
  placeholder: ReactNode;
  children: ReactNode;
}) {
  const [last, setLast] = useState<ReactNode>();
  if (!loading && last !== children) setLast(children);
  if (loading && last === undefined) return placeholder;
  return (
    <div className="keep-content" aria-busy={loading}>
      {loading ? last : children}
    </div>
  );
}
