import { useRef, useState } from 'react';

export type ReportSaveError = (message: string) => void;

/** 保留編輯內容，直到伺服器確認儲存，再關閉對話框並歸還焦點。 */
export function useCommunicationEdit() {
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save(
    form: HTMLFormElement,
    submit: (reportError: ReportSaveError) => Promise<boolean>,
  ) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    let reason = '';
    try {
      if (
        await submit((message) => {
          reason = message;
        })
      ) {
        form.closest('dialog')?.close();
      } else {
        setError(reason || '儲存失敗，請再試一次。');
      }
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return { save, saving, error };
}
