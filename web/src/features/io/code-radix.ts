/** 代碼的輸入與顯示進位；代碼一律以十進位字串保存。 */
export type CodeRadix = 10 | 16;

const isDecimal = (text: string) => /^\d+$/.test(text);

/** 依進位顯示代碼；非數字代碼原樣顯示。 */
export function formatCode(code: string, radix: CodeRadix): string {
  return radix === 16 && isDecimal(code)
    ? Number(code).toString(16).toUpperCase()
    : code;
}

/** 解析輸入的代碼為十進位字串；不合法時回傳 undefined。 */
export function parseCode(text: string, radix: CodeRadix): string | undefined {
  const value = text.trim();
  if (value === '') return '';
  if (radix === 10) return isDecimal(value) ? value : undefined;
  const hex = value.replace(/^0x/i, '');
  return /^[0-9a-f]+$/i.test(hex) ? String(parseInt(hex, 16)) : undefined;
}

/** 在清單、選單中標示代碼；16 進位加上 0x。 */
export function codeLabel(code: string, radix: CodeRadix = 10): string {
  return radix === 16 && isDecimal(code) ? `0x${formatCode(code, 16)}` : code;
}
