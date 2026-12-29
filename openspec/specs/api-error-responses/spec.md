# api-error-responses Specification

## Purpose

讓 API 的驗證錯誤與衝突回應帶有可機器判讀的內容，使用端能把錯誤對應到欄位並給出明確提示，一次列出全部需要修正的問題。

## Requirements

### Requirement: 驗證錯誤內容

API 因請求內容不合規則回應 400 時，SHALL 以 `application/problem+json` 回傳，`errors` 為欄位路徑對應錯誤訊息陣列的物件；欄位路徑 SHALL 使用請求 JSON 的 camelCase 名稱與陣列索引（例如 `pages[2].name`），與單一欄位無關的錯誤 SHALL 使用空字串鍵。錯誤訊息 SHALL 為可直接顯示的繁體中文。既有 API 的狀態碼、成功回應與授權行為 SHALL 不變。

#### Scenario: 頁面名稱重複

- **WHEN** 工程人員送出的案場配置中第 3 與第 6 個頁面名稱相同
- **THEN** 回應 400，`errors` 含 `pages[2].name` 與 `pages[5].name`，訊息為「頁面名稱重複」

#### Scenario: 整體規則錯誤

- **WHEN** 送出的排程每個時間列都沒有動作
- **THEN** 回應 400，`errors` 的空字串鍵含「至少一個時間列需有動作」

### Requirement: 衝突回應內容

API 因版本或狀態衝突回應 409 時，SHALL 以 `application/problem+json` 回傳 `code`（例如 `revisionConflict`、`inUse`、`duplicate`）與可直接顯示的說明；因使用中而拒絕刪除時 SHALL 列出使用者（例如使用該頁面的子系統）。

#### Scenario: 刪除使用中的模組

- **WHEN** 工程人員刪除仍有點位使用位址的通訊模組
- **THEN** 回應 409，`code` 為 `inUse`，並列出使用中的設備與點位
