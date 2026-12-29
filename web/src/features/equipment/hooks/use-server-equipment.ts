import { useQueryClient } from '@tanstack/react-query';
import { equipmentQuery } from '../api/equipment-queries';

/**
 * 畫面的設備是否要改由監控畫面快照與清單取得：非工程人員一律如此；工程人員還沒有
 * 完整資料時也是，已載入的沿用（不換掉正在看的畫面）。
 */
export function useServerEquipment(
  session: { readonly canEngineer: boolean } | null | undefined,
) {
  const client = useQueryClient();
  return (
    !session?.canEngineer ||
    client.getQueryData(equipmentQuery.queryKey) === undefined
  );
}
