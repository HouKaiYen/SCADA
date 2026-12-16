import type { AlarmSound } from '../api/alarm-store';

/** 一聲提示音：兩個短音。 */
function beep(context: AudioContext) {
  for (const [offset, frequency] of [
    [0, 880],
    [0.22, 660],
  ]) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + offset;
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.2, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.2);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.2);
  }
}

/** 播放警報聲，回傳停止函式。 */
export function playAlarmSound(sound: AlarmSound): () => void {
  if (sound === 'none') return () => undefined;
  const context = new AudioContext();
  beep(context);
  const timer =
    sound === 'repeat'
      ? window.setInterval(() => beep(context), 1200)
      : undefined;
  return () => {
    window.clearInterval(timer);
    void context.close();
  };
}
