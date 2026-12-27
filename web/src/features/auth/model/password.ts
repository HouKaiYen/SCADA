/** 密碼長度限制，須與伺服器一致。 */
const minLength = 12;
const maxLength = 128;

/** 回傳密碼不合規定的原因；合規時為 undefined。提示文字由各畫面決定。 */
export function passwordProblem(
  password: string,
): 'length' | 'blank' | undefined {
  if (password.length < minLength || password.length > maxLength)
    return 'length';
  return password.trim() ? undefined : 'blank';
}
