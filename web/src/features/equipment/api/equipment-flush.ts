/**
 * 一項修改「完成」的時機：離開欄位、下拉選單或勾選選定、按下按鈕、按 Enter、頁面隱藏或關閉。
 * 文字欄位輸入過程中的 input 事件不算完成，不會觸發送出。回傳停止監聽的函式。
 */
export function watchEditCompletion(onComplete: () => void): () => void {
  // 延後到事件處理完成：畫面元件的 onChange 先更新資料，再送出最新的內容
  const later = () => void setTimeout(onComplete, 0);
  const onKey = (event: Event) => {
    if ((event as KeyboardEvent).key === 'Enter') later();
  };
  document.addEventListener('focusout', later, true);
  document.addEventListener('change', later, true);
  document.addEventListener('click', later, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('pagehide', onComplete);
  return () => {
    document.removeEventListener('focusout', later, true);
    document.removeEventListener('change', later, true);
    document.removeEventListener('click', later, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('pagehide', onComplete);
  };
}
