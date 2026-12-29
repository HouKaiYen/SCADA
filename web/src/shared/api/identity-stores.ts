const resets = new Set<() => void>();

/** 查詢快取以外、在記憶體保存伺服器資料的地方，在這裡登記換身分時如何清空。 */
export function onIdentityReset(reset: () => void) {
  resets.add(reset);
}

/** 登出、登入失效或換了身分時呼叫，下一位不會看到前一位載入的內容。 */
export function resetIdentityStores() {
  for (const reset of resets) reset();
}
