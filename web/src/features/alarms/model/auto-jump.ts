import type { AlarmLevel } from '@/features/equipment';
import { reactionLevel } from './alarm-event';
import type { AlarmReactions } from '../api/alarm-store';

/** 使用者開啟自動跳頁、目前在監控總覽，且該等級由工程人員勾選自動切到圖控時才跳。 */
export function shouldJump(
  alarm: {
    readonly level?: AlarmLevel | null;
    readonly href?: string | null;
  },
  viewer: { readonly enabled: boolean; readonly onOverview: boolean },
  reactions: AlarmReactions,
): boolean {
  return (
    viewer.enabled &&
    viewer.onOverview &&
    !!alarm.href &&
    reactions[reactionLevel(alarm.level)].jump
  );
}

/** 標示由警報自動切換，目標畫面據此顯示返回監控總覽。 */
export const jumpHref = (href: string) =>
  `${href}${href.includes('?') ? '&' : '?'}from=alarm`;
