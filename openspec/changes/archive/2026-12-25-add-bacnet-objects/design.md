# Design

## Context

- `BacnetData.cs`：`scada_bacnet_devices`（Device → IPv4 位址＋連接埠）、`scada_bacnet_points`（原始點位 → 物件類型、實例 0–4194302、屬性）。
- `BacnetDriver` 以 ReadProperty 讀取單一數值，WriteProperty 可帶優先權；控制入口尚未接上 BACnet 寫入。`SamplingWorker` 已採集啟用的 BACnet 點位。
- 前端 `features/communication/model/address.ts` 以 `AddressSource`、`Address`（區段＋協定位址）表示 Modbus 模組與位址，③ 的使用情形、衝突、換址與複製都以此運作。

## Goals / Non-Goals

**Goals:**
- BACnet 的操作方式與 Modbus 一致，③ 共用同一套分配、警報與預覽。
- 使用者依廠商點表上的 `AI-3`、`BI:1` 等寫法即可填入，不必了解協定細節。

**Non-Goals:**
- 設備搜尋、MS/TP 路由、COV、Present_Value 以外的屬性。
- 自動交還（停止程式、排程結束時伺服器都不寫入 NULL）、選擇寫入優先權。

## Decisions

### 1. BACnet 設備視為模組，物件視為通訊位址

`AddressSource` 成為 Modbus 模組與 BACnet 設備的聯集，以 `protocol: 'bacnetIp'` 區分；`Area` 加入九種物件類型，`offset` 存物件編號。使用情形、衝突、換址、複製設備與狀態彙總因此直接沿用。這也對應後端：兩種協定都是 Device＋原始點位。

替代方案：另建 BACnet 設備與物件集合。③ 每處查詢都要處理兩種來源，不採用。

### 2. 解碼由物件類型決定

| 物件 | 解碼 | 可控制 |
|---|---|---|
| BI／BO／BV | 位元（0＝inactive、1＝active），可設反向或雙位元組合 | BO、BV |
| AI／AO／AV | 新增 `analog`：設備回傳的值即工程值，只設定顯示小數位 | AO、AV |
| MSI／MSO／MSV | 代碼對照，代碼自 1 起 | MSO、MSV |

不沿用 Modbus 的 `number` 解碼：它帶有資料型別、字組順序與縮放，對 BACnet 沒有意義且會讓使用者誤設。

BV、AV、MSV 是否真的可寫入由設備決定，畫面提示以廠商文件為準，預設唯讀。

### 3. 物件寫法

顯示統一為 `AI-3`。輸入接受縮寫或標準名稱，以空白、`-`、`:`、`_` 分隔或不分隔（`AI3`、`AI:3`、`analog-input 3`、`MV-1`）。一律讀寫 Present_Value（屬性 85），不要求使用者填屬性。

### 4. 預覽資料升版

預覽資料（現為 `equipment-store`）升為 v14。已有 v13 資料時保留使用者的設定，只補上示範用 BACnet 設備與物件，不加入示範設備，避免改動使用者已調整的頁面配置。

### 5. 伺服器端設定

設備為 `/api/acquisition/bacnet-devices`，物件為其下的 `objects`，單一物件的備註與刪除為 `/api/acquisition/bacnet-objects/{id}`。識別碼可由前端產生，前端以修改前後的差異送出，與 Modbus 相同；點表文字與編號範圍由前端解析，伺服器只收類型與編號並重新驗證。IP 與連接埠的唯一性由資料庫唯一索引保證。瀏覽器不再保存 BACnet 資料，決策 4 的預覽資料停用。

解碼新增 `analog`：設備回傳的值不換算，`decimalPlaces`（0–6）只供顯示。伺服器依物件類型檢查解碼方式、可否寫入與多狀態代碼自 1 起。

### 6. 寫入優先權 8，只由人工交還（2026-12-25 定案）

控制寫入以優先權 8（BACnet 的人工操作）寫 Present_Value，蓋過設備自己的排程。排程、連動、虛擬按鍵、控制群組與需量卸載都走同一控制入口，因此同樣使用優先權 8。交還是獨立的控制動作 `POST /api/points/{pointId}/commands`，內容 `{"kind":"release"}`（沒有 value），以同一優先權寫入 NULL；伺服器不自動交還，畫面說明按下交還前設備自己的排程不會生效。

寫入的值型別依物件類型：二進位為列舉 0／1（套用訊號反向）、類比為 REAL、多狀態為不帶號整數。一次命令只送出一個 WriteProperty，逾時不重送（套件預設會重送，改用 Begin／End 介面）。設備回錯誤、逾時或送不出時，紀錄為寫入失敗並回 502。

交還的權限：有狀態的開關點位需同時具備啟動與停止權限（交還後設備可能啟動或停止），其他點位需調整設定值權限。紀錄的對象種類為 `release`，併入該點位的控制紀錄與最近一次控制；需量卸載把交還視為卸載後的另一次操作，不再自動恢復。不是可控制 BACnet 物件的點位要求交還回 400。畫面以監控快照的 `releasablePointIds` 判斷哪些點位顯示交還按鈕。

### 7. BACnet 設備的通訊狀態

比照 Modbus 模組：採集每一輪記錄各設備結果（記憶體），原因為連線失敗、連線逾時、設備回應錯誤或部分點位異常。停用狀態存在 `scada_bacnet_devices.enabled`；停用後不讀取，點位品質為已停用。每台設備各自讀取，逾時的設備不拖慢其他設備。與 Modbus 模組相同，停用只停採集，控制命令仍照常送出。API 為 `GET /api/communication-status` 的 `bacnetDevices` 與 `PATCH /api/communication-status/bacnet-devices/{id}`。

## Risks / Trade-offs

- [一個 IP 與連接埠只對應一台設備] → 與後端結構一致；BACnet 路由器後方的設備在畫面註明尚不支援。
- [寫入後設備自己的排程持續被蓋過] → 控制卡片提供交還按鈕並以文字說明。
- [設備不支援優先權陣列（部分 Value 物件）] → 寫入 NULL 會回錯誤，如實回報交還失敗。

## Open Questions

無。
