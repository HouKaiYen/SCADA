import { act, fireEvent, screen, within } from '@testing-library/react';

/** 回答畫面上的確認視窗，回傳視窗中的說明文字；沒有出現視窗時測試失敗。 */
export async function answerConfirm(accept: boolean) {
  const dialog = await screen.findByRole('alertdialog');
  const message = dialog.querySelector('.confirm-dialog__message')!.textContent;
  const [cancel, action] = within(dialog).getAllByRole('button');
  // 等使用端在確認後的處理執行完
  await act(async () => {
    fireEvent.click(accept ? action! : cancel!);
  });
  return message;
}
