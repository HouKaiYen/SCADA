import { useState } from 'react';
import { allMessages } from '@/shared/api';
import {
  importProjectFile,
  type ImportPasswords,
} from '../api/config-versions';
import type { VersionJob } from './use-version-actions';

/** 匯入專案檔；檔案有密碼時先保留檔案，等使用者輸入密碼後重試。 */
export function useProjectImport(
  perform: (job: VersionJob) => void,
  setNotice: (notice: string) => void,
) {
  /** 等待輸入專案檔密碼的檔案 */
  const [locked, setLocked] = useState<{ file: File; problem: string }>();

  function importFile(file: File, passwords?: ImportPasswords) {
    let name: string | undefined;
    perform({
      run: async () => {
        try {
          name = await importProjectFile(file, passwords);
          setLocked(undefined);
        } catch (error) {
          const needed = allMessages(error).find(
            ({ path }) => path === 'password',
          );
          setLocked(needed && { file, problem: needed.message });
          if (!needed) throw error;
        }
      },
      done: () => {
        if (name !== undefined)
          setNotice(
            `已匯入「${name}」。目前的設定沒有改變，要套用請按「還原成這份設定」。`,
          );
      },
    });
  }

  return { locked, importFile, cancel: () => setLocked(undefined) };
}
