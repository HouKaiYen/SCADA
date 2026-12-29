## Context

- 設備編輯登記已實作：記憶體登記、5 分鐘期限、有操作時每分鐘續期、閒置釋放、每 10 秒查詢、工程人員接手、寫入 API 回 409 `lockedByOther`（`add-equipment-edit-locks`）。
- 圖控版面目前存在瀏覽器（`graphic-layout-store.ts` 使用 localStorage），後端尚無版面讀寫；`add-subsystem-graphics` 2.2 規劃以 `{subsystemId}-{pageId}` 識別並帶版本檢查。
- 使用者決定（2026-12-18）：以單一圖控頁面為單位、只鎖工程編輯。

## Goals / Non-Goals

**Goals**
- 事前看得到誰在編輯某個圖控頁面，同一頁面同時只有一人可改。
- 沿用設備登記的行為與畫面提示，使用者不需要學第二套規則。

**Non-Goals**
- 不鎖整個子系統或整份圖控；不鎖監控端的檢視與控制。
- 子系統標記大小與顯示名稱屬整個子系統的設定（`add-subsystem-graphics` 2.3），不屬於單一頁面，不在本變更的鎖範圍；沿用修訂號保護。

## Decisions

| 決定 | 選擇 | 理由 |
|---|---|---|
| 鎖定單位 | 一個圖控頁面（`{subsystemId}-{pageId}`） | 兩人改不同頁面不互相擋 |
| 登記服務的鍵 | 字串鍵，加上類型（`equipment`、`graphics`）組成 | 設備與圖控頁面的代號互不干擾；既有設備行為不變 |
| 登記 API | `PUT`／`DELETE /api/subsystem-graphics/{subsystemId}/pages/{pageId}/lock`、`GET /api/subsystem-graphics/locks`；接手為同一個 `PUT` 帶 `{ "takeover": true }` | 與設備一致的資源式路徑與回應 |
| 持有者識別、期限、續期、輪詢、接手權限 | 與設備相同（帳號加分頁代號、5 分鐘、60 秒續期、10 秒查詢、工程人員接手） | 一致性 |
| 伺服器強制 | 版面寫入（一般版面與燈具、點位總表、攝影機的儲存與刪除）他人持有時回 409 `lockedByOther`；攝影機以「監視＋頁面」為鍵，車廂監視器不分頁面故不受鎖影響 | 不只靠畫面唯讀 |
| 前端 | 抽出與設備共用的續期與查詢邏輯，圖控編輯畫面沿用唯讀與提示元件 | DRY |

## Risks / Trade-offs

- [圖控版面尚未在後端] → 本變更排在 `add-subsystem-graphics` 2.1–2.4 之後實作；前置未完成不開始。
- [泛化登記服務可能影響已完成的設備登記] → 先以既有的設備登記測試保護，泛化後全部維持通過再加入圖控。

## Open Questions

- 無。（鎖定單位與範圍已由使用者決定。）
