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

/** 播放警報聲，回傳停止函式；單次提示音播完自行釋放。瀏覽器不支援音訊時不發聲。 */
export function playAlarmSound(sound: AlarmSound): () => void {
  if (sound === 'none' || typeof AudioContext === 'undefined')
    return () => undefined;
  const context = new AudioContext();
  beep(context);
  const stop = () => {
    window.clearInterval(timer);
    window.clearTimeout(done);
    if (context.state !== 'closed') void context.close();
  };
  const timer =
    sound === 'repeat'
      ? window.setInterval(() => beep(context), 1200)
      : undefined;
  const done = sound === 'once' ? window.setTimeout(stop, 1000) : undefined;
  return stop;
}
