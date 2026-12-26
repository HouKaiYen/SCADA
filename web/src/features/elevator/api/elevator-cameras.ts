import { queryOptions, useQuery } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import {
  saveEach,
  type SavedSource,
  sourceFields,
  sourceInput,
  type VideoSource,
} from '@/features/cameras';
import type { Equipment, EquipmentData } from '@/features/equipment';
import { api, send } from '@/shared/api';

type SavedElevatorCamera = {
  readonly equipmentId: string;
  readonly revision: number;
  readonly configured: boolean;
  readonly online: boolean | null;
  readonly source: SavedSource;
};

export const elevatorSubsystem = 'elevator';

export const elevatorsOf = ({ equipment }: EquipmentData) =>
  equipment.filter(({ subsystemId }) => subsystemId === elevatorSubsystem);

export const elevatorCamerasQuery = queryOptions({
  queryKey: ['elevator-cameras'],
  queryFn: async () => {
    const body: unknown = await send(api.GET('/api/elevator-cameras'));
    return (body as SavedElevatorCamera[]).map(toSource);
  },
});

/** 車廂監視器以電梯的設備識別碼對應；名稱由畫面依設備帶入。 */
const toSource = ({
  equipmentId,
  revision,
  configured,
  online,
  source,
}: SavedElevatorCamera): VideoSource => ({
  id: equipmentId,
  code: '車廂',
  name: '',
  revision,
  configured,
  online,
  ...sourceFields(source),
});

/** 每台電梯的車廂監視器；伺服器還沒有的電梯視為尚未設定。 */
export const camerasOf = (
  elevators: readonly Equipment[],
  saved: readonly VideoSource[],
): VideoSource[] =>
  elevators.map(({ id, name }) => ({
    ...(saved.find((camera) => camera.id === id) ??
      toSource({
        equipmentId: id,
        revision: 0,
        configured: false,
        online: null,
        source: null,
      })),
    name,
  }));

export const saveElevatorCameras = (
  base: readonly VideoSource[],
  cameras: readonly VideoSource[],
) =>
  saveEach(base, cameras, {
    put: async (camera) => {
      const body: unknown = await send(
        api.PUT('/api/elevator-cameras/{equipmentId}', {
          params: { path: { equipmentId: camera.id } },
          body: { revision: camera.revision, source: sourceInput(camera) },
        }),
      );
      return { ...toSource(body as SavedElevatorCamera), name: camera.name };
    },
  });

/** 監控區使用；不登入的訪客不讀取（攝影機不開放訪客）。 */
export function useElevatorCameras() {
  const { data: session } = useQuery(sessionQuery);
  return useQuery({
    ...elevatorCamerasQuery,
    enabled: !!session,
    refetchInterval: 20_000,
  });
}
