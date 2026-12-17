/** 案場配置改存伺服器之前，預覽版存在瀏覽器的資料鍵（頁面、子系統配置、啟用狀態、順序）。 */
const legacyKeys = [
  'scada-preview-site-floors',
  'scada-preview-subsystem-floors',
  'scada-preview-subsystem-order',
];
const legacyPrefix = 'scada-preview-subsystem-';
const legacyDatabase = 'scada-preview';

type Storage = Pick<globalThis.Storage, 'length' | 'key' | 'removeItem'>;

/** 清除預覽版留在瀏覽器的案場資料，之後只顯示伺服器的案場配置。 */
export function clearLegacySiteData(
  storage: Storage = localStorage,
  databases:
    Pick<IDBFactory, 'deleteDatabase'> | undefined = globalThis.indexedDB,
) {
  const stale = Array.from({ length: storage.length }, (_, i) =>
    storage.key(i),
  ).filter(
    (key): key is string =>
      key !== null &&
      (legacyKeys.includes(key) || key.startsWith(legacyPrefix)),
  );
  for (const key of stale) storage.removeItem(key);
  databases?.deleteDatabase(legacyDatabase);
}
