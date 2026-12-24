import { useQueryClient } from '@tanstack/react-query';
import { equipmentQuery } from '../api/equipment-queries';

/**
 * 畫面的設備是否要改由監控畫面快照與清單取得：非工程人員一律如此；僅供查看時伺服器不提供工程資料，
 * 到期前已載入的沿用（不換掉正在看的畫面），重新開啟而沒有資料時改走同一條路。
 */
export function useServerEquipment(
  session:
    | { readonly canEngineer: boolean; readonly viewOnly: boolean }
    | null
    | undefined,
) {
  const client = useQueryClient();
  return (
    !session?.canEngineer ||
    (session.viewOnly &&
      client.getQueryData(equipmentQuery.queryKey) === undefined)
  );
}
