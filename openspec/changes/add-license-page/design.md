## Context

- 後端 `/api/licensing` 提供 `request`（下載 `{ version: 1, hostId }`）、`status`（`{ active: false }` 或 `{ version, hostId, pointLimit }`）、`import`（`{ payload, signature }`，payload 為 base64 的授權內容，signature 為 RSA-PSS 簽章；失敗一律 400、未設定公鑰為 503）。目前限定 administrator 角色。
- 主機識別碼為 64 碼十六進位（MachineGuid 雜湊）。
- 前端範例以瀏覽器保存授權與預覽用主機識別碼。

## Goals / Non-Goals

**Goals**

- 畫面與檔案格式完全對齊既有後端契約，串接時不改介面。

**Non-Goals**

- 額度計算方式（待販售方案確定）、發證工具、授權到期或模組授權。

## Decisions

1. **頁面位置**：工程區獨立頁 `/engineering/license`，頂端導覽列對工程人員顯示入口；不放入建置流程步驟，因為授權在任何階段都可能需要更新。
2. **錯誤訊息一致**：前端與後端都只回一種錯誤，避免從錯誤訊息推測授權檔內容。
3. **前端不驗簽章**：範例只檢查格式、長度上限（2048）、版本、主機與額度；簽章由伺服器以公鑰驗證。
4. **已用數量**：範例以「有點位使用或作為小數位、倍率來源的通訊位址，每個計 1 點」顯示，畫面註明計算方式待定。
5. **預覽工具**：產生示範授權檔（假簽章）與清除授權，只在預覽版提供，正式版移除。

## Risks / Trade-offs

- 額度計算方式未定，畫面上的已用數量可能與最終規則不同 → 頁面註明，後端提供已用數量 API 後以後端為準。

## Open Questions

1. **授權 API 的角色**：後端限定 administrator；依 add-scada-role-permissions 的新內建角色，管理員不能修改設定，授權應改由工程人員操作。待角色矛盾一併決定。
2. **額度規則用詞**：access-and-licensing 寫「按啟用的實體點位計數，共用引用計一次」，與 2026-12-10 決定的「每個啟用的通訊位址計 1 點」不同，待販售方案確定時修正。
