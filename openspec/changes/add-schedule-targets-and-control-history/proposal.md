# Proposal

## Why

③ 已可設定可控制點位與點位警報開關（`add-equipment-point-mapping`），但 ⑥ 排程只有一筆固定的照明示範，無法選擇控制對象；後端排程一筆只有一個時間點並以 7 天重複，無法表達「週一至週五 08:00 關閉、18:00 開啟」。控制與排程的稽核雖已記錄，畫面上卻看不到某個開關目前的狀態、最後是誰或哪筆排程切換的，以及下一次排程何時執行。

## What Changes

- 排程維護（⑥ 與監控區排程頁共用）：
  - 排程清單：名稱、控制對象、下次執行、草稿／已發布、啟用狀態。
  - 控制對象可選 ③ 設定的可控制數位點位（開／關）、代碼對照點位（代碼）、按鈕式點位（送出）、數值點位（設定值）與點位警報開關（警報開啟／警報關閉）。一筆排程可混合多個對象，共用時間表，每個時間列為各對象分別選動作；動作以寫入值保存，狀態文字只用於顯示。
  - 時間表：每週（勾選星期，多個時間列，每列為各對象的動作）或單次（日期＋時間＋各對象的動作），可設假日例外日期。
  - 沿用既有草稿、發布、啟用、停用、刪除與修訂號；發布前顯示未來 7 天的執行預覽。
- 控制紀錄：
  - 每個控制對象（可控制點位、點位警報開關）顯示目前狀態、最後一次變更（來源：手動／排程／連動、操作人或排程名稱、時間、結果）與下一次排程動作及時間。
  - 可展開最近 20 筆紀錄（含被後續指令覆蓋或失敗的命令與原因）。
  - 顯示於 ③ 點位設定、監控區設備卡片（含警報開關）。
- 後端：
  - 排程定義擴充為多個時間動作與星期集合；既有「首次時間＋每週」的排程可繼續讀取與執行。
  - 新增排程清單、目標下次執行與控制紀錄查詢 API。
  - 排程目標支援設備點位（`add-equipment-point-mapping` 的計算點）與點位警報開關。

不在本次範圍：連動規則畫面（⑥ 的連動仍沿用既有設定）、國定假日行事曆匯入、排程的批次複製。

## Capabilities

### New Capabilities

- `schedule-editing`：排程清單與編輯，涵蓋控制對象選擇、每週與單次時間表、多個時間動作、假日例外、執行預覽，以及草稿、發布、啟用與權限。
- `control-history`：控制對象的目前狀態、最後變更、下次排程與最近控制紀錄的查詢與呈現。

### Modified Capabilities

（無。`security-alarm-arming` 要求的「最後變更來源、下次排程動作」由 `control-history` 提供，需求不變。）

## Impact

- 後端：`Modules/EquipmentControl/Schedules`（`ScheduleService.Definition` 擴充、`EquipmentSchedule` 計算多個時間點、`ResolveAsync` 支援設備點位與警報開關）、`EquipmentControlAudit` 查詢、新增清單與紀錄 API；排程定義 JSON 的相容讀取。
- 前端：`web/src/features/schedules/`（以排程清單與編輯取代 `PreviewSchedules` 示範）、`web/src/features/equipment/components/point-editor/PointEditor.tsx`（控制紀錄區塊由頁面傳入）、監控設備卡片（含警報開關）。
- 依賴 `add-equipment-point-mapping`（可控制點位、點位警報開關、控制設定入庫）、`add-security-alarm-arming`（警報開關的控制與確認）、`add-scada-role-permissions`（排程編輯與發布權限）、`add-engineering-setup-flow`（⑥ 步驟）。

- 相關：`add-virtual-buttons` 新增排程對象「虛擬按鍵」與「控制群組」，並使用本變更的 `SourceName` 記錄來源，排在本變更之後實作。
