import { previewFloorImage } from '@/features/graphics/devices/preview-floor';
import type { SiteFloor } from './site-floors';
import { demoPlan, type SitePlan } from './site-plan';

/** 預覽版將圖檔存在瀏覽器的 IndexedDB；localStorage 容量不足以存圖。 */
const storeName = 'plans';
const maxBytes = 20 * 1024 * 1024;
const imageTypes = ['image/png', 'image/jpeg'];
export const planAccept = imageTypes.join(',');

/** 已載入的圖檔；尚未儲存的圖也只在此處 */
const loaded = new Map<string, { blob: Blob; src: string }>();

const result = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
  });

async function database() {
  const request = indexedDB.open('scada-preview', 1);
  request.onupgradeneeded = () => request.result.createObjectStore(storeName);
  return result(request);
}

function remember(id: string, blob: Blob) {
  const src = URL.createObjectURL(blob);
  loaded.set(id, { blob, src });
  return src;
}

/** 已可直接顯示的圖檔網址。 */
export const loadedPlanSrc = (id: string) =>
  id === demoPlan.id ? previewFloorImage().src : loaded.get(id)?.src;

/** 讀取圖檔網址；圖檔不存在時為 undefined。 */
export async function loadPlanSrc(id: string): Promise<string | undefined> {
  const ready = loadedPlanSrc(id);
  if (ready) return ready;
  const db = await database();
  try {
    const blob: unknown = await result(
      db.transaction(storeName).objectStore(storeName).get(id),
    );
    if (!(blob instanceof Blob)) return undefined;
    return loadedPlanSrc(id) ?? remember(id, blob);
  } finally {
    db.close();
  }
}

/** 讀入使用者選擇的圖檔，儲存案場配置前不寫入。 */
export async function readPlanFile(
  file: File,
): Promise<{ ok: true; plan: SitePlan } | { ok: false; error: string }> {
  if (!imageTypes.includes(file.type))
    return {
      ok: false,
      error: '只支援 PNG、JPG 圖檔，CAD 圖或 PDF 請先轉成圖片。',
    };
  if (file.size > maxBytes)
    return { ok: false, error: '圖檔超過 20 MB，請先縮小。' };
  const id = crypto.randomUUID();
  const image = new Image();
  image.src = remember(id, file);
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(image.src);
    loaded.delete(id);
    return { ok: false, error: '無法讀取這個圖檔，檔案可能已損壞。' };
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  return { ok: true, plan: { id, name: file.name, width, height } };
}

/** 寫入頁面使用的圖檔。 */
export async function storePlans(floors: readonly SiteFloor[]) {
  const ids = new Set(floors.flatMap(({ plan }) => (plan ? [plan.id] : [])));
  const added = [...loaded].filter(([id]) => ids.has(id));
  if (!added.length) return;
  const db = await database();
  try {
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    for (const [id, { blob }] of added) store.put(blob, id);
    await finished(transaction);
  } finally {
    db.close();
  }
}

/** 設定儲存後，清除沒有頁面使用的圖檔。 */
export async function prunePlans(floors: readonly SiteFloor[]) {
  const ids = new Set(floors.flatMap(({ plan }) => (plan ? [plan.id] : [])));
  const db = await database();
  try {
    const transaction = db.transaction(storeName, 'readwrite');
    const store = transaction.objectStore(storeName);
    for (const key of await result(store.getAllKeys()))
      if (!ids.has(String(key))) store.delete(key);
    await finished(transaction);
  } finally {
    db.close();
  }
}

const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    const fail = () => reject(transaction.error ?? new Error('IndexedDB'));
    transaction.oncomplete = () => resolve();
    transaction.onerror = fail;
    transaction.onabort = fail;
  });
