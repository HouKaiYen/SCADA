import type { ComponentProps } from 'react';
import { EditLockNotice as SharedEditLockNotice } from '@/shared/edit-lock';

/** 他人正在編輯這台設備時的提示。 */
export const EditLockNotice = (
  props: Omit<
    ComponentProps<typeof SharedEditLockNotice>,
    'subject' | 'children'
  >,
) => <SharedEditLockNotice {...props} subject="這台設備" />;
