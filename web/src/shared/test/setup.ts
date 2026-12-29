import { afterEach } from 'vitest';

// jsdom 沒有實作彈出視窗；個別測試需要更完整的行為時自行覆寫。
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
}

// 確認視窗與提示掛在各自的畫面根節點，cleanup 不會移除；測試中途失敗時若留著，後面的測試會跟著失敗。
if (typeof document !== 'undefined')
  afterEach(() => document.body.replaceChildren());
