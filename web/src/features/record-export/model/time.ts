const pad = (value: number, width = 2) => String(value).padStart(width, '0');

const date = (time: Date) =>
  `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
const clock = (time: Date) =>
  [time.getHours(), time.getMinutes(), time.getSeconds()]
    .map((part) => pad(part))
    .join(':');

/** CSV 的時間，依瀏覽器時區（與畫面相同）。 */
export const localText = (time: Date) => `${date(time)} ${clock(time)}`;

/** JSON 的時間：含時區位移的 ISO 8601。 */
export function localIso(time: Date) {
  const offset = -time.getTimezoneOffset();
  const size = Math.abs(offset);
  return `${date(time)}T${clock(time)}.${pad(time.getMilliseconds(), 3)}${offset < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

/** Excel 沒有時區，序號以 UTC 計算；平移後讓儲存格顯示畫面上的當地時間。 */
export const wallClock = (time: Date) =>
  new Date(time.getTime() - time.getTimezoneOffset() * 60_000);

/** 檔名用的時間，例如 20261227-103005。 */
export const fileStamp = (time: Date) =>
  `${date(time).replaceAll('-', '')}-${clock(time).replaceAll(':', '')}`;
