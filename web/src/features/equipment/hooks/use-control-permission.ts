import { useQuery } from '@tanstack/react-query';
import { grantsQuery } from '@/features/auth';
import {
  controlPermission,
  type ControlPermission,
} from '../model/control-permission';

/** 目前登入者的控制權限；授權載入前一律不可操作。 */
export function useControlPermission(): ControlPermission {
  return controlPermission(useQuery(grantsQuery).data);
}
