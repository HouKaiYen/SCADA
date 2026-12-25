import type { ComponentProps } from 'react';
import { EditLockNotice as SharedEditLockNotice } from '@/shared/edit-lock';
import type { ClaimState } from '../api/edit-locks';

/** 他人正在編輯這台設備時的提示。 */
export const EditLockNotice = (
  props: Omit<
    ComponentProps<typeof SharedEditLockNotice>,
    'subject' | 'children'
  >,
) => <SharedEditLockNotice {...props} subject="這台設備" />;

/** 被他人持有時設備的編輯區唯讀。 */
export const isLockedByOther = (state: ClaimState) =>
  state.status === 'blocked';
