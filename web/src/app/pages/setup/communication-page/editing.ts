type Transport = 'tcp' | 'rtu';

/** 新增中或編輯中的連線。 */
export type Editing =
  | { mode: 'new'; transport: Transport }
  | { mode: 'edit'; id: string }
  | undefined;
