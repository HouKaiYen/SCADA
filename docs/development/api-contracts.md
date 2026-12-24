# SCADA 後端介面

以下為目前可呼叫的 HTTP 介面。路徑相對於同來源 SCADA HTTPS 入口。JSON 採 camelCase，識別碼使用 UUID，時間使用帶時區的 ISO 8601 字串。受保護 API 使用登入回傳的 `__Host-scada-session` Cookie。未登入回傳 401，權限不足回傳 403。格式或範圍不符通常回傳 400，找不到指定資源回傳 404，版本或執行衝突回傳 409。使用者端須能處理空白的錯誤回應。

已改寫的 API 以 `application/problem+json` 回傳錯誤：400 的 `errors` 為欄位路徑（請求 JSON 的 camelCase 名稱與陣列索引，例如 `pages[2].name`；與單一欄位無關的錯誤用空字串鍵）對應可直接顯示的繁體中文訊息陣列，`details` 為供程式判讀的原因清單；409 帶 `code`（例如 `revisionConflict`）與可直接顯示的 `detail`，因使用中拒絕時以 `users` 列出使用者。尚未改寫的 API 仍可能回傳空白的 400。

後端建置時輸出 OpenAPI 文件 `web/openapi/scada.json`（只在開發環境另以 `/openapi/v1.json` 提供），前端以 `npm --prefix web run api:types` 產生 `web/src/shared/api/schema.d.ts`；CI 重新產生後比對，未更新即失敗。

## 登入與管理

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/health` | 200 與 `{"database":"ready"}`，資料庫未就緒為 503 |
| `POST /api/sessions` | `{username,password}`。成功為 204 並設定 Cookie。連續請求受速率限制，429 提供 `Retry-After` |
| `PUT /api/sessions/current/password` | `{currentPassword,newPassword}`。限主機本機，成功為 204 |
| `POST /api/accounts` | `{username,password,role}`。限管理員，成功為 201 |
| `GET /api/roles` | 工程人員讀取角色與授權明細：`{id,name,isBuiltIn,fullAccess,subsystems:[{id,actions}],devices:[{equipmentId,actions}],switches}` |
| `PUT /api/roles/{id}` | 工程人員送 `{name,subsystems,devices,switches}` 建立或更新角色，成功為 200。`subsystems` 為子系統授權（動作 `view`、`scheduleTime`、`scheduleTargets`、`schedulePublish`、`controlStart`、`controlStop`、`controlSetpoint`、`configure`），`devices` 為單一設備的排程與控制例外（有列時該設備只依例外動作，空陣列代表全部排除），`switches` 為全案場開關（`automationSwitch`、`loadSheddingSwitch`）。沒有 `view` 卻有其他動作、沒有 `scheduleTime` 卻有 `scheduleTargets` 或 `schedulePublish`、未知子系統或動作回傳 400；角色名稱與其他角色重複（忽略大小寫）回傳 409。更新會取代整份授權，工程人員角色不可修改 |
| `PUT /api/accounts/{username}/role` | 工程人員送 `{roleId}` 指派角色，成功為 200。改派最後一位工程人員會回傳 409 |
| `DELETE /api/sessions/current` | 登入後可呼叫，成功為 204 並清除 Cookie |
| `GET /api/sessions/current` | `{username,control,import,passwordChangeRecommended}`，`username` 為目前登入的帳號 |
| `GET /api/visitor-access` | 不需登入。`{subsystems}`：這個來源不登入可以查看的子系統；外部連線、沒有內部網段或沒有開放項目時為空陣列 |
| `POST /api/visitor-sessions` | 不需登入。符合條件時清除失效的登入 Cookie 並回 204，不符合為 401。之後不帶登入 Cookie 的查詢視為訪客，只能呼叫標示 `AllowVisitor` 的查詢端點，內容依開放的子系統過濾 |
| `GET`、`PUT /api/site/public-view` | 限工程人員。`{revision,subsystems,networks:[{network,excluded,description}]}`；開放的子系統須已啟用，版本衝突 409，格式錯誤 400 |
| `GET /api/capabilities` | 目前工作階段的 `{roleId,manageRoles,fullAccess,subsystems,devices,switches}`，授權內容同角色明細 |
| `GET /api/licensing/request` | 管理員下載授權申請 JSON |
| `GET /api/licensing/status` | 管理員查詢授權狀態或額度 |
| `PUT /api/licensing/license` | 管理員提交 `{payload,signature}` 簽章授權 |
| `GET /api/audit?limit=50` | 管理員唯讀查詢，`limit` 為 1–200 |

## 案場配置

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/site/configuration` | 已登入可讀。`{revision,plans,pages,subsystems}`：`plans` 為頁面使用中的平面圖 `{id,name,width,height}`；`pages` 為 `{id,name,planId}` 由下到上（`planId` 為平面圖識別碼，沒有圖面為 null）；`subsystems` 涵蓋全部子系統代碼，依儲存的顯示順序排列（沒有儲存過順序時依預設順序），每筆 `{id,enabled,pageIds}`。初始為修訂號 0、無頁面、全部未啟用 |
| `PUT /api/site/configuration` | 具匯入權限可送讀取時的 `revision` 與整份 `pages`、`subsystems`，`pages[].planId` 指向已上傳的平面圖（不存在時 400，`code` 為 `unknownPlan`），`subsystems` 的排列順序即顯示順序，未列出的子系統接在後面；新頁面用前端產生的 UUID，未列出的既有頁面視為刪除，未列出的子系統視為未啟用且無頁面。成功 200 回傳新設定並遞增修訂號；修訂號不符 409；驗證失敗 400，`details` 每筆為 `{target,id,code,subsystems?}`，`code` 為 `blank`、`tooLong`、`duplicate`、`duplicateId`、`unknownSubsystem`、`duplicateSubsystem`、`unknownPage`、`unknownPlan`、`noPages`（已啟用的子系統至少配置一頁，能源管理以卡片顯示、不使用頁面，不受此限）、`inUse`（移除仍被子系統配置的頁面，`subsystems` 列出使用中的子系統）。仍有設備的頁面或子系統回 409 `inUse` 並列出 `equipment`。會刪除已有的圖控版面且未帶 `removeLayouts: true` 時回 409 `layoutsInUse`，`layouts` 列出 `{subsystemId,subsystemName,pageId,pageName}`；確認後帶 `removeLayouts: true` 重送，只刪除該頁的標記位置、燈具與分區，設備與點位不受影響，且不可用來略過 `inUse`。稽核操作代碼 `site.configuration.save` |
| `POST /api/site/plans` | 具匯入權限，`multipart/form-data` 欄位 `file`（PNG 或 JPEG，20 MB 以內，依檔案內容判斷格式與尺寸）。成功 201 回傳 `{id,name,width,height}`；格式不符、損壞或過大 400，錯誤路徑 `file`；未登入 401、無權限 403。圖檔隨案場配置儲存才套用到頁面，沒有頁面使用且超過一天的圖檔於儲存時清除。稽核操作代碼 `site.plan.upload` |
| `GET /api/site/plans/{id}` | 已登入可讀，回傳圖檔內容與格式（可長期快取）；不存在 404 |

## 通訊連線、模組與位址

通訊位址不對操作員公開，以下皆需匯入權限（管理員、工程人員）；未登入 401、無權限 403。模組是連線底下的 Modbus 站號（設備類別 `communication-module`），位址是模組上的一個位元或 16 位元暫存器，新增時不啟用，由設備點位使用時才啟用。

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/acquisition/connections` | 全部連線，每筆 `{id,transport,host,port,serialPort,baudRate,dataBits,parity,stopBits,timeoutMs,retries,status,modules}`（不適用的欄位為 null），`modules` 每筆 `{id,name,unitId,addressCount,usedCount,status}`。`status` 依已啟用位址最近一筆樣本的品質彙總：`online`、`partial`、`offline`、`noData` |
| `POST /api/acquisition/connections` | `{transport,host,port}`（tcp）或 `{transport,serialPort,baudRate,dataBits,parity,stopBits}`（rtu），選填 `timeoutMs`（100–10000，預設 1000）、`retries`（0–5，預設 1）。可帶 `id`（前端產生的 UUID，模組與位址列也同樣可帶 `id`），已被使用時 409，`code` 為 `duplicateId`。成功 201 回傳該連線；驗證失敗 400（欄位路徑為上列欄位名）；IP 與連接埠或序列埠重複 409，`code` 為 `duplicateConnection` |
| `PUT /api/acquisition/connections/{id}` | 同新增；不可變更 `transport`（400，路徑 `transport`）；不存在 404 |
| `DELETE /api/acquisition/connections/{id}` | 成功 204；仍有模組 409，`code` 為 `hasModules` |
| `POST /api/acquisition/connections/{id}/modules` | `{name,unitId}`，TCP 的 Unit ID 為 0–255、RTU 為 1–247；成功 201；同連線 Unit ID 重複 409，`code` 為 `duplicateUnitId` |
| `PUT /api/acquisition/modules/{id}` | 同新增，改 Unit ID 後所有位址改用新站號通訊，點位與歷史保留 |
| `DELETE /api/acquisition/modules/{id}` | 成功 204 並一併刪除其位址；仍有位址被設備點位使用 409，`code` 為 `inUse` |
| `GET /api/acquisition/modules/{id}/addresses` | 依區段與位址排序，每筆 `{id,moduleId,area,offset,ref,note,enabled}`；`ref` 為參考位址（00001、40001，超過 9999 為 6 碼），`offset` 為自 0 起算的協定位址 |
| `POST /api/acquisition/modules/{id}/addresses` | `{from,to?,note?}` 加入同一區段的範圍，或 `{rows:[{address,note?}]}` 匯入（第一列不合格式視為標題略過）；單次最多 500 個。200 回傳 `{added,skipped,errors:[{line,message}]}`，已存在的位址計入 skipped；起訖不同區段、順序顛倒、超過上限或格式錯誤 400 |
| `PATCH /api/acquisition/addresses/{id}` | `{note}`，最多 200 字 |
| `DELETE /api/acquisition/addresses/{id}` | 成功 204；位址已啟用（被設備點位使用）409，`code` 為 `inUse` |

稽核操作代碼：`acquisition.connection.create|update|delete`、`acquisition.module.create|update|delete`、`acquisition.address.create|update|delete`。

## 設備與點位

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/equipment?subsystem=&page=` | 已登入可讀，依名稱排序。每筆 `{id,name,subsystemId,pageId,icon,showBesidePlan,firePanel,revision,pointCount}` |
| `POST /api/equipment` | 具匯入權限可送 `{id?,name,subsystemId,pageId,icon?,showBesidePlan?,firePanel?}`，成功 201，修訂號 0。子系統須啟用、頁面須為該子系統配置的頁面；400 的 `details` 每筆為 `{code,field}`，`code` 為 `blank`、`tooLong`、`invalidIcon`、`unknownSubsystem`、`subsystemDisabled`、`pageNotConfigured`、`duplicate`（同子系統同頁面名稱忽略大小寫重複） |
| `PUT /api/equipment/{id}` | 具匯入權限可送 `{revision,name,subsystemId,pageId,icon,showBesidePlan,firePanel}`，成功 200 並遞增修訂號；修訂號不符 409 |
| `DELETE /api/equipment/{id}` | 具匯入權限，成功 204。一併刪除設備點位與其歷史，不再被引用的通訊位址改回不啟用 |
| `GET /api/equipment/{id}/points` | 具匯入權限。`{equipmentId,revision,runPointId,cardRows,points}`；`cardRows` 為由上到下各列的點位 id，空陣列為預設排列；每個點位 `{id,name,addressId,decode,icon,offText,onText,unit,writable,pulse,feedbackPointId,feedbackTimeoutMs,codeRadix,history,states,alarm}`，`decode` 為 `{mode,bit,format,lowWordFirst,swapBytes,decimalPlaces,decimalPlacesSourceId,multiplier,multiplierSourceId,invert,bitCount,invalidRaw,multiplierIsPower,additionalAddressIds}`，`mode` 為 `direct`、`registerBit`、`registers`、`codeMap`（代碼取自 `states`）、`bitField`（暫存器自 `bit` 起 `bitCount` 個位元，有 `states` 時為代碼對照）、`bitCombo`（起始位址與 `additionalAddressIds` 的位元依序合成組合代碼，第一個為最高位，組合與顯示取自 `states`，至少 2 個、最多 8 個位元），`format` 如 `uint16`、`float32`、`bcd16`、`bcd32`；`invalidRaw` 為原始位元等於此值時不可判定，`multiplierIsPower` 表示倍率來源的值是 10 的次方 |
| `POST /api/equipment/{id}/point-previews` | 具匯入權限，送與發布相同內容，不寫入。回傳 `{errors,details,diff:{added,removed,changed},addresses:{enabled,released}}`，`errors` 與 `details` 同發布的 400 內容 |
| `PUT /api/equipment/{id}/points` | 具匯入權限可送 `{revision,runPointId,cardRows,points}` 整批發布，點位順序即顯示順序，新點位用前端產生的 UUID，未列出的既有點位連同歷史刪除。數值型別跨多個暫存器時由起始位址自動取後續位址。成功 200 回傳與讀取相同內容並遞增修訂號；修訂號不符 409；驗證失敗 400，`errors` 以 `points[3].addressId` 等路徑列出中文訊息，`details` 每筆為 `{pointId,code,field,detail}`，`code` 包含 `missingRegister`（`detail` 為缺少的 `{area,address}`）、`conflict`（`detail` 為佔用的 `{pointId,pointName,equipmentId,equipmentName}`）、`addressArea`、`unknownAddress`、`unknownSource`、`invalidDecoding`、`invalidState`、`invalidAlarm`、`invalidControl`、`invalidFeedback`、`invalidRunPoint`、`invalidCardRows`、`pointTaken`。發布後啟用點位使用的位址與小數位、放大倍率來源位址，不再被引用的位址改回不啟用。稽核操作代碼 `equipment.points.publish`；點位警報生效時一併建立或更新警報規則：數位與數值點位一條（名稱為警報文字、優先級為等級 1／3／5、分類為子系統、跳轉頁面為 `/monitoring/subsystems/{子系統}?page={頁面}`），多狀態點位每個有等級的代碼一條（名稱為「警報文字：狀態文字」）；來源條件為 `equals`、`above`、`below`。關閉警報、移除點位或刪除設備時規則同步移除，已有事件紀錄的規則保留為歷史並不再連動。 |

## 點位、圖控及警報

工程人員可瀏覽所有圖控。其他角色的圖控版面與畫面快照，依該子系統是否有 `view` 授權判斷，且子系統須使用該頁面。圖控一律以子系統與頁面識別。已登入且無權限的直接請求回傳 403。修改角色授權後，現有登入工作階段的後續 HTTP 請求會套用新權限。

使用者無權查看警報所指的圖控時，警報回應的 `pagePath` 為 null。警報清單、匯出、單筆、規則（`GET /api/alarm-rules/{id}`，依規則分類）與確認依子系統查看權判斷，規則與 `AlarmEvent` 推送相同；工程人員不受限。

| 方法與路徑 | 請求或回應 |
|---|---|
| `GET /api/points/{pointId}/latest` | 最近一筆 `{pointId,sampledAt,value,quality}` |
| `GET /api/points/{pointId}/history` | 選填 `from`、`to`、`limit`，回傳按時間排序的採樣陣列 |
| `PATCH /api/points` | 具匯入權限可送 `{pointIds,enabled}` |
| `GET /api/points/{id}/binding` | 具匯入權限可查詢目前的模擬點位位址 |
| `PUT /api/points/{id}/binding` | 具匯入權限可送 `{expectedAddress,address}` 變更模擬點位位址，保留點位 ID |
| `GET /api/points/{id}/binding/changes` | 具匯入權限可查詢最近 100 筆位址異動，包含原位址、新位址、操作者與時間 |
| `GET /api/points/{id}/binding/modbus`、`PUT /api/points/{id}/binding/modbus` | 讀取或用 `{expectedAddress,address}` 改綁 Modbus。位址為 `{area,address}` |
| `GET /api/points/{id}/binding/bacnet`、`PUT /api/points/{id}/binding/bacnet` | 讀取或用 `{expectedAddress,address}` 改綁 BACnet。位址為 `{objectType,objectInstance,propertyId}` |
| `GET /api/points/{id}/references` | 具匯入權限可查詢關聯，回傳 `{pointId,references}`， |
| `POST /api/point-binding-imports` | 具匯入權限上傳 CSV 或 Excel 點表（可加 `?protocol=modbus 或 bacnet`），回 201 與 `Location`，內容含 `id`、`status: preview` 與每列檢查結果；正式資料不變，內容暫存 30 分鐘 |
| `PATCH /api/point-binding-imports/{id}` | 送 `{status:"applied"}` 套用暫存內容。正式資料已被改動或已套用過回 409（整批不套用），過期或不存在回 404，其他狀態值回 400 |
| `GET /api/points/{id}/decoding` | 具匯入權限可讀取衍生點規則與修訂號 |
| `PUT /api/points/{id}/decoding` | 送 `{revision,rule}`。新建時使用修訂號 0，另提供 `deviceId,name` |
| `POST /api/point-decoding-previews` | 送 `rule`，回傳原始來源和解碼結果及品質 |
| `PUT /api/simulator/{address}` | 管理員寫入模擬來源，`{value}`，可用 null 模擬失聯 |
| `GET /api/subsystem-graphics/{subsystemId}/pages/{pageId}` | 子系統頁面的圖控版面 `{version,positions,lights}`，需該子系統查看權限；子系統未使用該頁回 404 |
| `PUT /api/subsystem-graphics/{subsystemId}/pages/{pageId}` | 具匯入權限可送 `{version,positions,lights}` 整份取代。`positions` 的 `equipmentId` 為設備識別碼，單點標記為 `point:{設備點位識別碼}`；引用不存在的設備或點位回 409 `missingReference`，版本不符回 409 |
| `GET /api/subsystem-graphics/{subsystemId}/settings`、`PUT` 同路徑 | 子系統的標記大小與名稱顯示 `{revision,markerSize,showLabels}` |
| `GET /api/screens/{screen}/snapshot` | 畫面（例如 `page:{子系統}:{頁面}`）的設備與點位最新讀值 |
| `POST /api/alarm-rules` | 具匯入權限可送 `{name,category,priority,pagePath,sources}`，來源為 `{pointId,activeValue}` |
| `GET /api/alarm-source-points` | 規則可引用的點位清單；具匯入權限（與建立規則相同） |
| `GET /api/alarms?state=active` | 即時警報快照，只含可查看子系統的警報；每筆附 `href`（與 `AlarmEvent` 相同，沒有目標時為 null） |
| `GET /api/alarms` | 預設 `state=all`（歷史）；選填 `from,to,category,pointId,deviceId,priority,limit,offset`；`format=csv` 匯出。清單與匯出都先依子系統查看權過濾，再套用分頁 |
| `GET /api/alarms/{id}` | `{alarm,playlistPath}`，未具攝影機權限時不提供播放清單路徑；無權查看的警報回 404 |
| `PUT /api/alarms/{id}/acknowledgement` | 具控制權限可確認警報，重複確認仍回 204；無權查看的警報回 404 且不寫入 |
| `GET /api/cameras/{camera}/{asset}` | 具攝影機權限可讀取同來源 HLS 播放清單或影像分段 |

模擬點位改綁時，`expectedAddress` 需與目前位址相同。原位址已變更或新位址已被占用時回傳 `409`。填入目前位址則回傳 `200`，省略位址異動紀錄。找不到點位或點位類型未支援時回傳 `404`。

Modbus／BACnet 改綁同樣需要匯入權限，回應包含 `deviceId` 和目前 `address`。Modbus 位址採零起算，範圍 0–65535，區域為 `coil`、`discreteInput`、`inputRegister` 或 `holdingRegister`。BACnet 採物件類型、實例與屬性的組合。同設備位址衝突或原位址已變更時回傳 409。既有設備、點位 ID 和歷史資料會保留。

批次預覽與發布採 `multipart/form-data`，檔案欄位為 `file`，上限 1 MiB、500 筆。UTF-8 CSV 或 `.xlsx` 第一張工作表的前三欄依序為 `pointId,expectedAddress,address`，首列為欄名。Excel 位址應設為文字，匯入拒絕公式。回應包含 `valid`、`published` 與逐列檢查結果。可辨識的點位會附 `referencesPath`，供操作員查看影響。參照項目包含 `kind`、`resourceId`、`use`，可靠度參照另有 `effectiveAt`。

一個匯入檔使用一種協定。預設為 `simulation`。Modbus 使用 `?protocol=modbus`，位址欄格式如 `holdingRegister:7`。BACnet 使用 `?protocol=bacnet`，位址欄格式為 `物件類型:實例:屬性`，例如 `2:7:85`。兩個位址欄皆使用同一格式。

衍生點規則的 `sources` 是按順序排列的原始點位 ID。位元拆分用 `registerBit` 與 `bit`，代碼對照用 `codeMap` 與 `codes`，多暫存器用 `registers` 與 `format`，電梯逐樓 DI 用 `discreteInputs` 與 `discreteValues`。位元欄位用 `bitField` 與 `bit`、`bitCount`（有 `codes` 時為代碼對照，否則回傳欄位數值），多位元組合用 `bitCombo` 與 `codes`（組合代碼，第一個來源為最高位，未定義的組合為不可判定）。多暫存器可設定 `lowWordFirst`、`swapBytes`、`decimalPlaces`、`decimalPlacesSource`、`multiplier` 及 `multiplierSource`，格式含 `bcd16`、`bcd32`（任一位數大於 9 時不可判定），`invalidRaw` 等於原始位元時不可判定，`multiplierIsPower` 時倍率來源的值作為 10 的次方（需為整數）。解碼使用各來源點的採樣值，來源缺資料、DI 衝突或未知代碼時會回傳 `indeterminate`。

## 控制與分析

| 方法與路徑 | 請求或回應 |
|---|---|
| `POST /api/points/{pointId}/commands` | 送 `{value}`。點位須可寫。一般角色需取得該設備與動作的手動控制授權。結果含 `outcome,feedback,observedValue` |
| `GET /api/control/interlocks`、`/{id}` | 連動規則清單與單筆：`id,revision,name,enabled,draft,published,hasUnpublishedChanges,pausedReason,lastTriggeredAt,state`。引用的設備須全部可查看；沒有任何子系統查看權回 403。`draft` 只給工程人員，其他帳號只看已發布的規則。`state` 為 `{results,remaining,reason}`，停用或全部暫停時為 null |
| `GET /api/control/schedules` | 帳號可查看的排程清單（全部對象都有查看權者），沒有任何子系統查看權回 403。每筆含 `id,revision,enabled,draft,published,hasUnpublishedChanges`、`targets`（`kind,pointId,name,subsystemId,pageId,valid`，名稱為「設備－點位」）與 `next`（`at` 與 `actions:[{kind,pointId,value}]`；依發布版本，停用或沒有下次執行為 null） |
| `GET /api/control/schedules/{id}` | 讀取草稿、發布版本、啟用狀態及修訂號 |
| `GET /api/control/schedules/{id}/occurrences?days=7` | 依草稿計算未來 1–31 天的執行時間點：`[{at,holiday,actions:[{kind,pointId,value,valid}]}]` |
| `GET /api/control/targets/{pointId}/summary?kind=` | 控制對象摘要，`kind` 為 `control`（預設）或 `arming`：`{pointId,kind,current,last,next}`。`current` 為 `{value,at,quality}`，控制取點位最新樣本，警報開關取保存值；`last` 為最後一筆紀錄；`next` 為 `{at,value,scheduleId,name}`，沒有啟用中的排程為 null。需所屬設備查看權，否則 403 |
| `GET /api/control/targets/{pointId}/history?kind=&from=&to=&take=` | 控制紀錄，由新到舊，`take` 為 1–20（預設 20），`from` 含、`to` 不含；較舊紀錄以最舊一筆的 `at` 作下一次的 `to`。每筆含 `id,at,source,actor,name,value,outcome,feedback,reason,scheduleId,overriddenBy`。`source` 為 `manual,schedule,interlock`；`reason` 為 `holiday,invalidTarget,forbidden,superseded,writeFailed,timedOut` 或 null。需所屬設備查看權，否則 403 |
| `PUT /api/control/schedules/{id}/draft` | 送 `{revision,definition}`，建立用修訂號 0 |
| `POST /api/control/schedules/{id}/revisions?revision=N` | 發布草稿為新版本，回 201 及新修訂號；對象無效或單次排程時間已過回 400 |
| `PATCH /api/control/schedules/{id}?revision=N` | 送 `{enabled}` 啟用或停用，回 200 及更新後的排程（含修訂號） |
| `DELETE /api/control/schedules/{id}?revision=N` | 刪除排程，成功為 204 |
| `PUT /api/control/interlocks/{id}/draft` | 工程人員送 `{revision,definition:{name,nodes,edges}}` 存草稿，建立用修訂號 0；草稿可不完整 |
| `POST /api/control/interlocks/{id}/revisions?revision=N` | 工程人員發布草稿，回 201；未通過檢查回 400，`details` 為 `[{nodeId,text}]` |
| `PATCH /api/control/interlocks/{id}?revision=N` | 具「開關連動」權送 `{enabled}`；未發布的規則回 400 |
| `DELETE /api/control/interlocks/{id}?revision=N` | 工程人員刪除規則，成功為 204 |
| `POST /api/control/interlocks/{id}/evaluation-previews` | 工程人員試算一次，回 200：`{results,remaining,timers,dispatches,notices,problems}`；不儲存、不送控制。可送 `definition`（未儲存內容）、`points`、`alarms`（鍵為 `source:id`）、`window`（節點 id）、`at`、`previous:{results,timers}`，省略者沿用目前讀值 |
| `GET`、`PATCH /api/control/interlock-switch` | 連動總開關 `{paused,updatedBy,updatedAt}`；切換送 `{paused}`，需「開關連動」權 |
| `GET /api/operation-log?from=&to=&source=&result=&text=&subsystem=&equipment=&before=&limit=` | 操作紀錄，由新到舊，`{items,next}`；下一頁把 `next` 帶入 `before`，`limit` 1–200（預設 50）。每筆 `id,at,source,actor,target,action,value,valueText,result,reason,detail,scheduledAt,subsystemId,equipmentId`。`source` 為 `manual,schedule,rule`；`result` 為 `success,failed,timeout,skipped,missed`；`action` 為 `control,arming,log,rule` 或操作代碼（如 `schedule.publish`、`alarm.acknowledge`）。只列出可查看設備的紀錄，沒有任何子系統查看權回 403 |
| `GET /api/reliability/equipment` | 各設備目前的可靠度判斷點位；點位移除後該欄為 `null` 且 `needsReselection` 為 `true` |
| `PUT /api/reliability/equipment/{equipmentId}/binding` | 具匯入權限可送 `{operatingPointId,operatingValue,faultPointId,faultValue,validForSeconds}` |
| `DELETE /api/reliability/equipment/{equipmentId}/binding` | 不再分析這台設備 |
| `GET /api/reliability/equipment/{equipmentId}/report` | 必填 `from,to`，回傳可靠度及區間明細 |
| `GET /api/reliability/reports` | 各設備累計到現在的結果 |
| `GET /api/energy/points/{pointId}/usage` | 必填 `from,to`，水電累積表趨勢，詳見下節 |
| `POST /api/energy/demand/simulation-previews` | 登入後可重播模擬需量，回傳階段事件 |
| `POST /api/energy/demand/simulation/runs` | 具匯入權限可保存模擬批次，回傳 201、摘要及詳情路徑 |
| `GET /api/energy/demand/simulation/runs` | 登入後可查詢最近 100 筆摘要 |
| `GET /api/energy/demand/simulation/runs/{id}` | 登入後可讀取已保存的採樣、門檻與事件 |

### 水電用量查詢

使用圖控的原始點位 ID。呼叫端應指定累積用量點，電力類別以 kWh 表示，給排水類別以 m³ 表示。範圍包含兩端採樣，最多 10,000 筆，超出或起訖順序無效為 400，點位不存在或設備類別不符為 404。

回應的 `from/to` 是請求範圍，`observedFrom/observedTo` 是實際採樣涵蓋的範圍。後端對相鄰的有效、非負累積讀值取差。缺資料為 `missing`，計數倒退為 `counterDecreased`，兩者的區間 `usage` 為 null。 `total` 加總有效差值，無有效區間時為 null。圖表應顯示採樣涵蓋範圍及品質，以區分區間缺口與實際零用量。

```json
{
  "pointId": "31f3c46d-a686-43d3-8726-c460eb0be379",
  "unit": "kWh",
  "from": "2026-01-01T00:00:00Z",
  "to": "2026-01-01T01:00:00Z",
  "observedFrom": "2026-01-01T00:00:00Z",
  "observedTo": "2026-01-01T01:00:00Z",
  "total": 5,
  "intervals": [
    { "from": "2026-01-01T00:00:00Z", "to": "2026-01-01T01:00:00Z", "usage": 5, "quality": "good" }
  ]
}
```

### 需量模擬重播

請求傳入 `stageCount`、`stages` 和 `readings`。省略 `stageCount` 時使用三階段。每階段需傳 `shedAbove`、`restoreAtOrBelow`、`delaySeconds` 與設備 UUID 陣列 `devices`。卸載門檻須遞增，復歸門檻不得遞減，且各階段復歸門檻須低於同階段卸載門檻。採樣須依時間遞增，每筆含 `at` 和 `kilowatts`，null 表示資料中斷並重設待觸發延遲。

成功回傳 `{stageCount,events}`。每筆事件提供 `stage`（從 1 起算）、`direction`（`shed` 或 `restore`）、`at`、`kilowatts` 及 `devices`。卸載先低後高，復歸先高後低，兩者都套用個別階段延遲。上限為 10,000 筆採樣、每階段 500 台設備，採樣筆數乘以各階段設備數量總和不得超過 100,000。無效輸入回傳 400。此端點只重播呼叫端提供的採樣，事件由回應傳回。

用相同請求格式 POST 到 `/api/energy/demand/simulation/runs` 可保存重播結果。需要匯入權限，成功時回傳 201、`{id,createdAt,stageCount}` 及 `Location`。GET 詳情回傳 `{id,createdAt,replay}`，其中 `replay` 含 `stageCount,stages,readings,events`，階段延遲在詳情中以 TimeSpan 字串 `delay` 表示。找不到批次時回傳 404。每批保存當時的設定快照，供折線圖重現原始曲線及事件。

重播及歷史詳情中的每個事件包含 `feedback`，元素為 `{deviceId,isShed}`，表示該事件後的模擬設備狀態。若設備仍受其他啟用階段卸載，單一階段復歸後仍回傳 `isShed: true`。既有批次由保存的事件順序補出回饋。

### 設備控制

首版設備控制介面為 `POST /api/points/{pointId}/commands`，JSON 請求提供數值 `value`。以 `EquipmentControl:Points:{pointId}:Writable` 啟用模擬點位。工程人員不受限。其他角色須對點位所屬設備取得手動控制授權（子系統授權，或該設備的例外）：`ManualActions` 鍵 `start` 為 `controlStart`、`stop` 為 `controlStop`、其餘為 `controlSetpoint`，並須由請求值唯一對應一個鍵。不屬於任何設備的點位、無對應或對應不唯一時回傳 403。

`FeedbackPointId` 可指定同設備的回饋點，省略時讀取命令點。`FeedbackTimeoutMs` 預設為 1000。手動、排程與連動不分優先順序：同一點位依受理順序執行，最後一次為準，先受理的命令在控制紀錄中記錄覆蓋它的命令。API 分別回傳寫入結果與回饋狀態。

### 設備連動

連動規則為節點圖：節點 `{id,config,x,y}`、連線 `{from,to,toPort?}`，節點種類與發布檢查見 `openspec/changes/add-automation-rules`。草稿與發布版本分開保存，發布才替換執行版本；啟用、發布與恢復總開關時以當下結果為起始狀態，不補做。停用、發布與啟停會清除即時狀態，修訂號不符回 409。同一規則 1 分鐘內第 11 次執行時自動停用並發出系統警報。每個動作各自經共用控制服務執行與稽核。舊版的條件清單讀取時轉換為節點圖。

稽核依操作記為 `control.interlock-settings`（草稿）、`control.interlock-publish`、`control.interlock-enable`、`control.interlock-disable`、`control.interlock-delete`、`control.interlock-pause-all` 或 `control.interlock-resume-all`。

### 稽核查詢

`GET /api/audit?limit=50` 提供管理員查詢，按時間由新到舊排列，單次最多 200 筆。回應整合已標記 HTTP 操作的狀態碼，以及控制命令的來源與設備回饋。HTTP 稽核只取操作代碼、登入身分、固定或 GUID 對象、時間及結果。資料庫寫入失敗時記錄服務錯誤。新增點位改綁與備份還原入口時，需一併接上稽核並驗證成功及拒絕情境。

### 排程管理

排程只由排程功能建立；主機設定檔的 `EquipmentControl:Schedules` 已移除，保留該區段時不會執行，服務啟動時記錄警告。每次執行在 PostgreSQL 以排程 ID、點位 ID、對象種類（`control` 或 `arming`）與原定時間唯一識別。服務啟動前錯過的排程記為 `missed`，假日例外記為 `holiday`，送入控制服務的排程可用命令 ID 查到設備回饋。刪除排程時執行紀錄一併刪除，控制紀錄保留結果與排程名稱。

稽核依操作記為 `schedule.edit`、`schedule.publish`、`schedule.enable`、`schedule.disable` 或 `schedule.delete`，包含排程 ID、操作者及 HTTP 結果。

`definition` 包含 `firstAt`（ISO 8601 含時區）、`weekly`、`holidays`（日期陣列）及 `targets`（`{pointId,action}` 陣列）。動作由伺服器的點位 `ManualActions` 對應設備寫入值。一般角色依目標點位所屬設備判斷：讀取需 `view`；修改須對前後全部目標有 `scheduleTime`，目標集合有增減（含建立新排程）另需 `scheduleTargets`；發布、啟用、停用需 `schedulePublish`；刪除需 `scheduleTargets`。涉及多個目標時，每個目標都須通過授權，任一不通過即整筆回傳 403。

新排程先保存草稿，發布後須另行啟用。已啟用排程的草稿可獨立修改，發布才替換執行版本。只有生效時間之後的排定時刻會執行。修訂號不符回傳 409。

## 即時更新

SignalR Hub 路徑為 `/hubs/realtime`，同來源客戶端使用登入 Cookie。使用 SignalR 客戶端連線，由 `POST /hubs/realtime/negotiate?negotiateVersion=1` 協商。可使用 WebSocket，受網路限制時可由客戶端選擇其他協商提供的傳輸。未登入時協商回傳 401，認證到期後連線關閉。

| 伺服器事件 | 參數 | 收到事件後 |
|---|---|---|
| `PointSamplesChanged` | 無 | 重新讀取目前開啟的畫面快照或 `/api/points/{pointId}/latest` |
| `AlarmsChanged` | 無 | 重新讀取 `/api/alarms?state=active`，需要時更新已開啟的警報詳情 |

各事件會在資料寫入成功後送出。未啟用畫面訂閱的連線持續接收上述通知。所有登入連線都保留 `AlarmsChanged`，控制與設定仍由 HTTP API 處理。

### 畫面訂閱

呼叫 Hub 方法 `SubscribeScreen(screen)` 訂閱或切換一個畫面，子系統頁面為 `page:{子系統代碼}:{頁面識別碼}`。只有具備該畫面讀取權限的工作階段可訂閱。呼叫 `UnsubscribeScreen()` 停止該畫面更新。成功訂閱或取消後，該連線停收全域 `PointSamplesChanged`。

`ScreenPointSamplesChanged` 帶一個 `{screen,changes}` 物件。每筆變更為 `{pointId,value,quality,sampledAt,version}`。畫面快照也回傳每筆 `version`，沒有歷史採樣時為 null。版本是固定六位小數的 UTC 字串，可用字串順序比較同一點位的更新，避免 JavaScript 日期轉換丟失微秒精度。

1. 先註冊事件處理程序，再連線與訂閱。快照載入期間暫存該畫面事件。
2. 讀取 `GET /api/screens/{screen}/snapshot`，逐點套用版本嚴格大於快照中版本的事件。略過其他畫面、重複及舊版本。換頁時清除上頁暫存並重新讀取快照。
3. 遇到 `ScreenSnapshotRequired` 時重新讀取快照。斷線時可暫用 HTTP 輪詢，連線恢復後重新訂閱並採用相同的快照合併流程。服務不重播離線事件。

登出後伺服器會撤銷該工作階段的監控資格。服務重啟會清除伺服器端工作階段，新版登入 Cookie 須重新登入。升級前發出的 Cookie 可沿用原有 HTTP 契約，重新登入後可開啟畫面訂閱。
