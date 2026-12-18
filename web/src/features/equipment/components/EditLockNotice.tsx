import type { ClaimState } from '../api/edit-locks';

/** 他人正在編輯這台設備時的提示：說明目前唯讀；管理員可接手。 */
export function EditLockNotice({
  state,
  ownName,
  canTakeOver,
  onTakeOver,
}: {
  state: ClaimState;
  /** 目前登入的帳號；編輯者是自己時表示在另一個視窗 */
  ownName?: string;
  canTakeOver: boolean;
  onTakeOver: () => void;
}) {
  if (state.status !== 'blocked') return null;
  return (
    <output className="edit-lock-notice">
      <strong>
        {state.holder === ownName
          ? '你在另一個視窗編輯'
          : `「${state.holder}」編輯中`}
      </strong>
      <span>這台設備目前唯讀，編輯者完成或閒置 5 分鐘後即可編輯。</span>
      {canTakeOver && (
        <button type="button" onClick={onTakeOver}>
          接手編輯
        </button>
      )}
    </output>
  );
}

/** 被他人持有時設備的編輯區唯讀。 */
export const isLockedByOther = (state: ClaimState) =>
  state.status === 'blocked';
