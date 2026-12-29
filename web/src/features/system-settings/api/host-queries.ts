import {
  queryOptions,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { api, send } from '@/shared/api';

async function loadHostStatus() {
  const view = await send(api.GET('/api/host-status'));
  return {
    installed: view.installed,
    running: view.running,
    startedAt: view.startedAt,
    internalAddresses: view.internalAddresses,
    externalAddress: view.externalAddress,
    scheme: view.scheme,
    port: Number(view.port),
    startsAtBoot: view.startsAtBoot,
    version: view.version,
  };
}

export const hostStatusQuery = queryOptions({
  queryKey: ['host-status'],
  queryFn: loadHostStatus,
});

/** 主機操作完成後重新讀取狀態與最近操作。 */
function useHostAction<T>(run: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    // 不等重新讀取完成：重新啟動後伺服器暫時讀不到
    onSettled: () => {
      for (const queryKey of [hostStatusQuery.queryKey, ['audit']])
        void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export const useRestartServer = () =>
  useHostAction<void>(() => send(api.POST('/api/server-restarts')));

export const useStartupSetting = () =>
  useHostAction((startsAtBoot: boolean) =>
    send(api.PUT('/api/startup-setting', { body: { startsAtBoot } })),
  );
