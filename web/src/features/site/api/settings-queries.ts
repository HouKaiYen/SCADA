import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { loadPublicView, savePublicView } from './public-view';
import {
  loadHistoryRetention,
  saveHistoryRetention,
  saveSiteName,
  type HistoryRetention,
} from './site-basics';
import { siteQuery } from './site-queries';

const publicViewKey = ['site', 'public-view'] as const;
const retentionKey = ['history-retention'] as const;

/** 免登入查看設定與立即儲存。 */
export function usePublicView() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: publicViewKey,
    queryFn: loadPublicView,
  });
  const save = useMutation({
    mutationFn: savePublicView,
    onSuccess: (saved) => client.setQueryData(publicViewKey, saved),
    // 例如他人剛改過（409）：重新讀取伺服器上的設定
    onError: () => client.invalidateQueries({ queryKey: publicViewKey }),
  });
  return { query, save };
}

export const useHistoryRetention = () =>
  useQuery({ queryKey: retentionKey, queryFn: loadHistoryRetention });

export function useSaveHistoryRetention(
  onSaved: (value: HistoryRetention) => void,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveHistoryRetention,
    onSuccess: (value) => {
      client.setQueryData(retentionKey, value);
      onSaved(value);
    },
    // 例如他人剛改過（409）：重新讀取伺服器上的設定
    onError: () => client.invalidateQueries({ queryKey: retentionKey }),
  });
}

export function useSaveSiteName() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: saveSiteName,
    onSuccess: (_, value) =>
      client.setQueryData(
        siteQuery.queryKey,
        (site) => site && { ...site, name: value },
      ),
  });
}
