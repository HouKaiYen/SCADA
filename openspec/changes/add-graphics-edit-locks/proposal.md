## Why

設備已有編輯登記（`add-equipment-edit-locks`），兩人不會同時改同一台設備。圖控版面（卡片排列、標記與燈具位置、輪廓）同樣由工程人員編輯，改接後端後也會有兩人同時改同一個圖控頁面、後存者被修訂號擋下才發現的情況。希望事前就看得到「誰正在編輯這個圖控頁面」。

## What Changes

- 以「一個圖控頁面」（識別 `{subsystemId}-{pageId}`）為單位登記編輯者，其他工程人員看到該頁面唯讀與編輯者名稱；編輯其他頁面不受影響。
- 只鎖工程區的圖控編輯；監控端（操作員檢視與控制）不受影響。
- 機制與設備相同：登記期限 5 分鐘、有操作時續期、閒置或離開自動釋放、每 10 秒查詢、工程人員可強制接手、伺服器端對版面寫入回 409 `lockedByOther`、修訂號仍為最後防線。
- 登記服務由「以設備代號為鍵」泛化為「以字串為鍵並區分類型（設備、圖控頁面）」，既有設備登記行為不變。
- **前置條件**：圖控版面須先改接後端（`add-subsystem-graphics` 任務 2.1–2.4、`add-frontend-data-layer` 任務 3.5）。目前版面只存在瀏覽器，沒有共用資料，加鎖沒有意義，因此本變更在前置完成前不實作。

## Capabilities

### New Capabilities

- `graphics-edit-locks`: 圖控頁面的編輯登記、他人唯讀、自動釋放、伺服器端強制與強制接手。

### Modified Capabilities

（無。設備編輯登記的要求不變，只在實作上泛化登記服務的鍵。）

## Impact

- 後端：`Modules/Equipment` 的登記服務泛化後移到共用位置（暫定 `Modules/EditLocks`）；圖控版面寫入 API（`add-subsystem-graphics` 2.2、2.3）加入持有者檢查；新增圖控頁面的登記 API。
- 前端：`web/src/features/graphics` 的圖控編輯依登記狀態唯讀並顯示編輯者；沿用 `edit-locks` 的續期與查詢邏輯。
- 相依：`add-equipment-edit-locks`（機制）、`add-subsystem-graphics`（版面後端）、`add-frontend-data-layer`（圖控改接）。與進行中的變更無衝突決策。
