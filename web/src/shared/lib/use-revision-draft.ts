import { useRef, useState } from 'react';
import { ConflictError, saveFailure } from '@/shared/api';

/**
 * 有修訂號的設定的編輯草稿：沒有修改時跟著伺服器，修改後保留到儲存成功。
 * - 儲存途中又修改：保留後來的修改，仍是未儲存。
 * - 他人已更新：改顯示最新內容，避免下次儲存蓋掉他人的內容。
 * - 其他失敗：保留輸入，修正後可再儲存。
 */
export function useRevisionDraft<T>({
  saved,
  save,
  reload,
  savedNotice,
  keeps = (error) => !(error instanceof ConflictError),
}: {
  saved: T;
  save: (content: T) => Promise<unknown>;
  /** 儲存後重新讀取；失敗時也重新讀取，取得最新的修訂號 */
  reload: () => Promise<unknown>;
  savedNotice: string;
  /** 失敗時是否保留輸入 */
  keeps?: (error: unknown) => boolean;
}) {
  const [draft, setDraft] = useState<{ readonly content: T }>();
  // 儲存完成時用來判斷途中有沒有再修改
  const latest = useRef(draft);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const current = draft ? draft.content : saved;

  function replace(next: typeof draft) {
    latest.current = next;
    setDraft(next);
  }

  return {
    /** 畫面上的內容 */
    current,
    edited: draft !== undefined,
    saving,
    notice,
    problem,
    change(content: T) {
      replace({ content });
      setNotice('');
      setProblem('');
    },
    /** 放棄修改，改顯示伺服器內容 */
    revert() {
      replace(undefined);
      setNotice('');
      setProblem('');
    },
    async submit() {
      const sent = draft;
      setSaving(true);
      setProblem('');
      let failure: { readonly error: unknown } | undefined;
      try {
        await save(current);
      } catch (error) {
        failure = { error };
        setProblem(saveFailure(error));
      }
      await reload();
      if (failure ? !keeps(failure.error) : latest.current === sent) {
        replace(undefined);
        if (!failure) setNotice(savedNotice);
      }
      setSaving(false);
    },
  };
}
