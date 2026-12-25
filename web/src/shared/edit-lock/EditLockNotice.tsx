import type { ReactNode } from 'react';
import type { ClaimState } from './claim';
import './edit-lock.css';

/** 他人正在編輯時的提示：說明目前唯讀；管理員可接手。 */
export function EditLockNotice({
  subject,
  state,
  ownName,
  canTakeOver,
  onTakeOver,
  children,
}: {
  /** 被鎖定的對象，例如「這台設備」 */
  subject: string;
  state: ClaimState;
  /** 目前登入的帳號；編輯者是自己時表示在另一個視窗 */
  ownName?: string;
  canTakeOver: boolean;
  onTakeOver: () => void;
  children?: ReactNode;
}) {
  if (state.status !== 'blocked') return null;
  return (
    <output className="edit-lock-notice">
      <strong>
        {state.holder === ownName
          ? '你在另一個視窗編輯'
          : `「${state.holder}」編輯中`}
      </strong>
      <span>{subject}目前唯讀，編輯者完成或閒置 5 分鐘後即可編輯。</span>
      {canTakeOver && (
        <button type="button" onClick={onTakeOver}>
          接手編輯
        </button>
      )}
      {children}
    </output>
  );
}
