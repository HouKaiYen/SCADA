/** 預覽用的示範設備與攝影機只放在 3F–12F；案場頁面改由伺服器提供後，以頁面名稱判斷。 */
const demoNames = new Set(Array.from({ length: 10 }, (_, i) => `${i + 3}F`));

export const isDemoFloor = (page: { readonly name: string }) =>
  demoNames.has(page.name.trim().toUpperCase());
