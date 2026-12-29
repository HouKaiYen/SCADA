import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { allMessages } from '@/shared/api';
import { confirmAction } from '@/shared/ui';
import {
  configVersionsQuery,
  deleteConfigVersion,
  downloadProjectFile,
  restoreConfigVersion,
  saveConfigVersion,
  type ConfigVersion,
} from '../api/config-versions';
import { savedTime } from '../model/saved-time';

/** 一次寫入：`run` 成功後執行 `done`。 */
export type VersionJob = {
  run: () => Promise<unknown>;
  done: () => Promise<void> | void;
};

/** 專案存檔的寫入操作，以及結果提示與失敗原因。 */
export function useVersionActions() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [exporting, setExporting] = useState<ConfigVersion>();

  const change = useMutation({
    mutationFn: async ({ run }: VersionJob) => run(),
    onMutate: () => {
      setNotice('');
      setProblem('');
    },
    onSuccess: (_result, { done }) => done(),
    onError: (error) =>
      setProblem(
        allMessages(error)
          .map((item) => item.message)
          .join('；'),
      ),
    onSettled: () =>
      client.invalidateQueries({ queryKey: configVersionsQuery.queryKey }),
  });

  const perform = (job: VersionJob) => change.mutate(job);

  function save(name: string, note: string, onSaved: () => void) {
    if (!name.trim()) {
      setProblem('名稱不可空白');
      return;
    }
    perform({
      run: () => saveConfigVersion(name.trim(), note.trim()),
      done: () => {
        setNotice(`已儲存「${name.trim()}」。`);
        onSaved();
      },
    });
  }

  function download(version: ConfigVersion, password: string) {
    perform({
      run: () => downloadProjectFile(version, password),
      done: () => {
        setExporting(undefined);
        setNotice(`已下載「${version.name}」的專案檔。`);
      },
    });
  }

  async function restore(version: ConfigVersion) {
    const accepted = await confirmAction({
      action: '還原',
      message:
        `確定還原成「${version.name}」（${savedTime(version.savedAt)}）？\n\n` +
        '整個案場的工程設定會換成這份存檔，所有人立即套用，還沒儲存的修改會放棄。\n' +
        '這份存檔沒有的點位會移除，它們的歷史讀值也會一併刪除，之後無法復原。\n' +
        '目前的設定會先自動存檔，還原錯了可以再換回來。',
      danger: true,
    });
    if (!accepted) return;
    perform({
      run: () => restoreConfigVersion(version.id),
      done: async () => {
        await navigate('.', {
          replace: true,
          state: { restored: version.name },
        });
        // 各頁的資料全部重新載入
        await client.resetQueries();
      },
    });
  }

  async function remove(version: ConfigVersion) {
    const accepted = await confirmAction({
      action: '刪除',
      message: `確定刪除存檔「${version.name}」？目前的設定不受影響。`,
      danger: true,
    });
    if (!accepted) return;
    perform({
      run: () => deleteConfigVersion(version.id),
      done: () => setNotice(`已刪除「${version.name}」。`),
    });
  }

  return {
    perform,
    busy: change.isPending,
    notice,
    setNotice,
    problem,
    exporting,
    setExporting,
    save,
    download,
    restore,
    remove,
  };
}
