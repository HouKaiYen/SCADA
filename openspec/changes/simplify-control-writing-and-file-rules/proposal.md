## Why

架構檢視後，兩個工作階段逐項討論出共同結論：控制服務直接建立三種協定的寫入類別，日後加協定要改核心流程；前端有五個 `model/`、`api/` 檔超過 400 行，後端有上限檢查、前端純邏輯檔卻沒有；唯讀查詢類別有 `Reader`、`Query`、`Catalog` 三種叫法。

## What Changes

- 控制寫入抽出一個小介面 `IPointControlWriter`，模擬、Modbus、BACnet 各自實作並由 DI 註冊；控制服務不再認識個別協定的寫入類別。
- 前端五個大檔按主題拆開，各功能 `index.ts` 對外匯出不變；`.ts` 檔訂 400 行上限，由 ESLint 檢查。
- 唯讀查詢統一以 `Reader` 命名，並補進命名表。
- 操作方式、API 與資料表都不變。

不做的項目：

- 不拆成多個專案或服務，也不把控制紀錄、操作紀錄、控制衝突搬成新模組：它們讀的是控制模組自己的資料，搬出去只會多出跨模組的公開型別。
- 不合併 `AutomationSwitch`、`UpcomingSchedules`、`ControlTargetTexts`：都有兩處以上使用。`ScheduleService`、`InterlockService` 與旁邊的類別合併會超過 300 行。
- 不按「型別、預設值、驗證、轉換」拆前端檔案：改一個概念會要同時開好幾個檔。

## Capabilities

### New Capabilities

（無）

### Modified Capabilities

- `file-responsibilities`：新增控制寫入的擴充方式、前端檔案行數上限與唯讀查詢的命名。

## Impact

- 後端：`EquipmentControl/Writing`、控制服務與模組註冊；三個查詢類別改名。
- 前端：`equipment`、`automation`、`device-templates`、`lighting` 的 `model/` 與 `api/`；`eslint.config.js`。
- 文件：`docs/development/code-organization.md`。
