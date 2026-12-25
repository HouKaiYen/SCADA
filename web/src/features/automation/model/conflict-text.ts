import { sourceNames, type ControlCommand } from './conflict';

export const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('zh-TW', { hour12: false });

export const commandBy = (command: ControlCommand) =>
  `${sourceNames[command.source]}「${command.actor}」${command.note ? `（${command.note}）` : ''}`;
