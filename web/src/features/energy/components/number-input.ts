/** 清空輸入框時視為尚未填寫。 */
export const numberOf = (input: HTMLInputElement) =>
  Number.isNaN(input.valueAsNumber) ? null : input.valueAsNumber;
