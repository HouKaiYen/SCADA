import type { CommunicationData } from './communication-data';

/** 位址識別碼對應新的備註 */
export type AddressNotes = ReadonlyMap<string, string>;

/** 兩份資料只差在備註時，回傳改變的備註；有其他差異或完全相同時為 undefined。 */
export function changedNotes(
  before: CommunicationData,
  after: CommunicationData,
): AddressNotes | undefined {
  if (
    before.modules !== after.modules ||
    before.addresses.length !== after.addresses.length
  )
    return undefined;
  const notes = new Map<string, string>();
  for (const [index, item] of after.addresses.entries()) {
    const previous = before.addresses[index];
    if (previous === item) continue;
    if (previous.id !== item.id) return undefined;
    notes.set(item.id, item.note);
  }
  return notes.size > 0 ? notes : undefined;
}

export const withNotes = <T extends CommunicationData>(
  data: T,
  notes: AddressNotes,
): T =>
  notes.size === 0
    ? data
    : {
        ...data,
        addresses: data.addresses.map((item) => {
          const note = notes.get(item.id);
          return note === undefined ? item : { ...item, note };
        }),
      };
