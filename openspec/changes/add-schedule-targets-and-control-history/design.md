# Design

## Context

現有後端（`Modules/EquipmentControl`）：

| 項目 | 現況 | 限制 |
|---|---|---|
| 排程定義 | `ScheduleService.Definition(FirstAt, Weekly, Holidays, Targets[{PointId, Action}])`，以 JSON 存於 `ManagedSchedule.Draft／Published`，修訂號、發布、啟停、刪除已有 API（`/api/control/schedules/{id}`） | 一筆只有一個時間點，每週＝首次時間每 7 天；沒有清單 API |
| 排程執行 | `EquipmentScheduleWorker` 依 `EquipmentSchedule.GetNext` 執行，`EquipmentScheduleRun` 防重複，錯過的時間點不補執行 | 只算單一時間點 |
| 目標解析 | `ResolveAsync` 只接受啟用的非計算點，可控制與動作值取自 appsettings `EquipmentControl:Points` | 設備點位為計算點（`add-equipment-point-mapping`），控制設定改存資料庫；不認得警報開關 |
| 控制稽核 | `EquipmentControlAudit(PointId, Actor, Source, Value, AcceptedAt, ExecutedAt, Outcome, Feedback, ObservedValue)` | 沒有查詢 API；不記錄排程名稱、目標種類與未執行原因 |

前端 ⑥ 為 `PreviewSchedules` 單筆照明示範。

## Goals / Non-Goals

**Goals:**
- 一筆排程表達「星期集合 × 多個時間動作」，且不改變既有排程的執行結果。
- 排程、手動、連動對可控制點位與點位警報開關走同一控制入口與稽核，狀態摘要與紀錄只從稽核與排程推得。

**Non-Goals:**
- 連動規則編輯畫面、國定假日行事曆、跨案場排程。

## Decisions

### 1. 排程定義 v2 與相容讀取

```
Definition v2 {
  name, mode: "weekly" | "once",
  days: DayOfWeek[]            // weekly
  date: DateOnly               // once
  entries: [{ time: "HH:mm", nextDay?: boolean, actions: [{ target: number, op: "set" | "pulse" | "arm" | "disarm", value?: number }] }]
  holidays: DateOnly[],
  targets: [{ kind: "control" | "arming", pointId }]
}
```

- 讀取時以是否有 `entries` 判斷版本；v1（`firstAt`、`weekly`、`targets[{pointId, action}]`）轉為 `mode=weekly`、`days=[firstAt 的星期]`、`entries=[{firstAt 的時間, action}]`，`mode=once` 若 `weekly=false`。只在工程人員修改並發布時寫回 v2，不做資料庫批次轉換。
- `nextDay` 表示該時間列在所屬那天的下一天執行（規格「排程時間表」的「隔天」）；假日例外依所屬那天判斷，同時間的重複檢查以（`time`, `nextDay`）為鍵。
- 時間以案場時區（設定值，預設 `Asia/Taipei`）換算；台灣無日光節約，仍以時區資料計算以免日後換案場出錯。
- 同一排程可混合不同種類的 `targets`；每個時間列以 `actions` 為各對象指定動作（`target` 為 `targets` 的索引，沒有列出的對象該時間不動作）。動作一律以寫入值保存，不以狀態文字判斷：數位為 `set` 加邏輯值 0／1，代碼對照為 `set` 加代碼值，數值為 `set` 加工程值，按鈕為 `pulse`，警報開關為 `arm`／`disarm`。狀態文字與代碼文字只在清單、預覽與紀錄顯示時查出。v1 的 `action`（狀態文字）於讀取時依當時的控制設定轉為寫入值。

替代方案：一個時間動作存成一筆排程。清單會爆量、無法一起啟停，不採用。

### 2. 執行

`EquipmentSchedule` 改為依 v2 產生時間點序列（每週：自上次執行後依 `days × entries` 找下一個；單次：唯一時間點），`EquipmentScheduleRun` 仍以「排程 ID＋時間點」防重複，錯過不補執行的規則不變。假日例外的時間點不送命令，但寫入一筆 `Outcome = skipped` 的稽核（原因「假日例外略過」），讓紀錄可解釋。

### 3. 目標解析

`ResolveAsync` 改由 `add-equipment-point-mapping` 的控制設定表讀取：`control` 目標須為可控制的設備點位，動作依保存的寫入值經控制入口換算原始值（反向、放大倍率與字序由控制入口處理）；代碼已不在代碼表、或按鈕以外的對象收到 `pulse` 時視為對象無效；`arming` 目標須為已啟用「提供警報開關」的點位。解析失敗的目標標記為「對象無效」並略過（寫入 `skipped` 稽核，原因「對象無效」），同排程其他目標照常執行。

### 4. 稽核擴充與查詢

- `EquipmentControlAudit` 新增欄位：`TargetKind`（control／arming）、`SourceName`（排程或連動規則名稱）、`ScheduleId`、`Reason`（未執行或失敗原因）。新增索引 `(PointId, TargetKind, AcceptedAt DESC)`。
- API：
  - `GET /api/control/targets/{pointId}/summary?kind=`：目前狀態（控制取點位最新樣本，警報開關取保存值）、最後一筆稽核、下一個排程時間點。
  - `GET /api/control/targets/{pointId}/history?kind=&from=&to=&take=20`。
  - `GET /api/control/schedules`：清單（含已發布版本的下次執行、是否有草稿、對象是否有效）。
  - `GET /api/control/schedules/{id}/occurrences?days=7`：依草稿計算的時間點。
- 授權：summary 與 history 需該設備的圖控查看權；清單與預覽需排程查看權，沿用 `add-scada-role-permissions`。

替代方案：另建「狀態變更紀錄」表。會與控制稽核重複、可能不一致，不採用。

### 5. 前端

- `web/src/features/schedules/`：`ScheduleList`、`ScheduleEditor`（對象挑選器沿用 ③ 的子系統／頁面／設備篩選，時間表為星期勾選＋時間動作列，預覽 7 天）。⑥ 與監控排程頁共用，權限決定是否可編輯。
- `ControlSummary` 元件：狀態摘要一行＋展開最近 20 筆；用於 ③ 點位設定（可控制點位與提供警報開關的點位）、監控卡片控制區（含警報開關）。③ 顯示「預覽中的操作不會記錄」。
- 預覽版先以 localStorage 模擬排程與紀錄，串接時替換資料來源。預覽的時間列以 `values[]`（依 `targets` 順序，`null` 為不動作）表示、對象以 `arming` 區分種類；API 與資料庫採本設計的 `actions`（2026-12-14 決定），由前端資料存取層互轉：數位、代碼與數值為 `set`，按鈕為 `pulse`，警報開關的 1／0 為 `arm`／`disarm`，`null` 不產生動作。介面不變。

## Risks / Trade-offs

- [v1／v2 並存] → 讀取轉換集中在一處並以單元測試涵蓋；BDD 驗證既有排程升級後照常執行。
- [稽核量增加（假日與無效對象也寫紀錄）] → 只有排程時間點才寫，量與排程數成正比；索引支援依對象查最近紀錄。
- [狀態摘要的「目前狀態」與現場不一致（例如設備被就地操作）] → 數位與數值點位以最新樣本為準，不以最後命令推論；警報開關由 SCADA 保存，無此問題。

## Migration Plan

部署時新增稽核欄位與索引（既有列的新欄位為空）。排程定義不批次轉換。回退時舊版程式忽略新欄位；已存成 v2 的排程在舊版無法讀取，回退前需停用這些排程（於釋出說明註記）。
