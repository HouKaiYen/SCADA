import type { AlarmLevel } from '@/features/equipment';

export type AlarmSound = 'none' | 'once' | 'repeat';
/** 警報發生時，監控畫面的反應 */
export type AlarmReaction = {
  readonly popup: boolean;
  readonly sound: AlarmSound;
  /** 自動切到設備所在的圖控 */
  readonly jump: boolean;
};
export type AlarmReactions = Readonly<Record<AlarmLevel, AlarmReaction>>;

export const defaultReactions: AlarmReactions = {
  重大: { popup: true, sound: 'repeat', jump: true },
  一般: { popup: true, sound: 'once', jump: false },
  提示: { popup: false, sound: 'none', jump: false },
};
