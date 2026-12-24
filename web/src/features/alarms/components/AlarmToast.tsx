import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { AlarmLevel } from '@/features/equipment';
import './alarm-toast.css';

/** 比兩種動畫（兩下 1.4 秒、減少動態 1.6 秒）略長 */
export const flashMs = 1700;

/** 右下角的通知區；不擋住畫面操作，依急迫順序由上而下。 */
export function AlarmToasts({ children }: { children: ReactNode }) {
  return (
    <div className="alarm-toasts" role="region" aria-label="警報通知">
      {children}
    </div>
  );
}

/** 一則警報通知；點內容直接跳到警報所在的畫面。 */
export function AlarmToast({
  level,
  badge = level,
  label = '警報發生',
  title,
  href,
  newTab = false,
  onOpen,
  onClose,
  children,
  actions,
}: {
  level: AlarmLevel;
  badge?: string;
  label?: string;
  title: string;
  /** 警報所在的畫面 */
  href?: string;
  newTab?: boolean;
  onOpen?: () => void;
  onClose: () => void;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const body = (
    <>
      <span className="alarm-toast__level">
        <span className="alarm-badge" data-level={level}>
          {badge}
        </span>
        {label}
      </span>
      <strong>{title}</strong>
      {children}
      {(href || onOpen) && (
        <span className="alarm-toast__go">點此跳到警報畫面 →</span>
      )}
    </>
  );
  return (
    <article className="alarm-toast" data-level={level} role="alert">
      {href ? (
        <Link
          className="alarm-toast__body"
          to={href}
          target={newTab ? '_blank' : undefined}
          onClick={onOpen}
        >
          {body}
        </Link>
      ) : onOpen ? (
        <button type="button" className="alarm-toast__body" onClick={onOpen}>
          {body}
        </button>
      ) : (
        <div className="alarm-toast__body">{body}</div>
      )}
      <button
        type="button"
        className="alarm-toast__close"
        aria-label={`關閉通知：${title}`}
        onClick={onClose}
      >
        ×
      </button>
      {actions && <div className="alarm-toast__actions">{actions}</div>}
    </article>
  );
}

/**
 * 視窗四周的紅色漸層閃兩下，不攔截操作。每秒少於三次，避免誘發光敏性不適；
 * 系統設定減少動態時只淡入淡出一次。
 */
export function AlarmFlash({
  level,
  onDone,
}: {
  level: AlarmLevel;
  onDone?: () => void;
}) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const timer = setTimeout(() => done.current?.(), flashMs);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div
      className="alarm-flash"
      data-level={level}
      data-testid="alarm-flash"
      aria-hidden="true"
    />
  );
}
