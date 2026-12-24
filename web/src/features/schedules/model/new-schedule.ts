import type { Schedule } from '../api/schedule-api';

/** 排程識別碼。用亂數位元組而非 randomUUID，因為非 https 的內網網址沒有後者。 */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  return [
    hex.slice(0, 4),
    hex.slice(4, 6),
    hex.slice(6, 8),
    hex.slice(8, 10),
    hex.slice(10),
  ]
    .map((part) => part.join(''))
    .join('-');
}

/** 尚未存到伺服器的新排程；第一次儲存或發布時建立。 */
export const emptySchedule = (name: string): Schedule => ({
  id: newId(),
  name,
  revision: 0,
  enabled: false,
  hasDraft: true,
  targets: [],
  draft: {
    mode: 'weekly',
    days: [1, 2, 3, 4, 5],
    targets: [],
    entries: [{ time: '08:00', values: [] }],
    holidays: [],
  },
});
