# Tasks

## 1. 步驟定義與狀態

- [x] 1.1 在 `web/src/app/pages/setup/setup-steps.ts` 以 TDD 定義八個步驟（key、編號、名稱、說明、狀態判斷），以及 `defaultStep`、`blockingStep`、步驟 key 解析（未知 key 回到 `floors`）。以 Vitest 驗證：① 依「至少一個樓層且至少一個啟用子系統」判斷完成、未實作步驟為建置中、預設步驟規則、未完成提示只指向前面的 `todo` 步驟。

## 2. 建置流程頁

- [x] 2.1 新增 `EngineeringSetup.tsx` 與樣式：步驟列（編號、名稱、狀態文字與圖示、`aria-current="step"`）、未完成提示與前往連結、上一步／下一步、`?step=` 同步與 `popstate`，以及 ② ③ ⑤ ⑦ ⑧ 的建置中說明。在瀏覽器驗證切換、重新整理停留、瀏覽器上一頁、首尾步驟按鈕停用、390 寬度步驟列可橫向捲動，且鍵盤可操作步驟列。
- [x] 2.2 第 ① 步嵌入 `PreviewSubsystemSettings` 並更名為「樓層及子系統」，加入 `onDirtyChange`、`onSaved`：儲存後狀態立即變為已完成，未儲存時切換步驟會確認、取消後保留編輯，關閉分頁前提示。在瀏覽器驗證上述情境。
- [x] 2.3 第 ④ 步嵌入圖控管理清單、第 ⑥ 步嵌入排程維護；路由改為 `/engineering` 顯示流程頁，`/engineering/subsystems`、`/engineering/schedules` 導向對應步驟，圖控編輯頁加入返回 ④ 的連結。在瀏覽器驗證舊網址導向與從圖控編輯返回 ④，並執行 `npm --prefix web run lint`、`typecheck`、`test`、`format:check` 全數通過。
