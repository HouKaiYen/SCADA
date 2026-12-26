import { vi } from 'vitest';

export type Download = { readonly name: string; readonly blob: Blob };

/** jsdom 不會真的下載：收下畫面交給瀏覽器的檔案。在每個測試開始時呼叫。 */
export function captureDownloads() {
  const downloads: Download[] = [];
  let pending: Blob | undefined;
  URL.createObjectURL = (blob) => {
    pending = blob as Blob;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    downloads.push({ name: this.download, blob: pending! });
  });
  return downloads;
}
