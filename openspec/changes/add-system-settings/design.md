# Design

## Context

- `LicenseWorker` 持有 `TrialClock`，試用時間只在程式啟動時歸零；`GET /api/run-status` 供頁首提示使用。排程在試用結束期間略過，恢復後只記錄錯過，不補執行。
- `src/Scada.Tray` 已可每 2 秒檢查服務與 `/api/health`，但沒有啟動、重新啟動與停止，也沒有登入 Windows 後自動出現。
- SCADA 服務以低權限的 `NT SERVICE\SCADA` 執行，不能改變自己的服務設定；圖示程式以一般使用者執行，預設不能啟動或停止服務。
- 安裝檔（`add-windows-installer`）尚未實作，服務註冊、權限與捷徑由它負責。本 change 定義行為與程式端，安裝步驟列在該 change。
- 「主機與授權」沿用既有功能，依 Apple HIG 的資訊層級、相關控制分組與不同寬度的版面調整。

## Goals / Non-Goals

**Goals:**

- 所有主機操作都有按鈕，不需指令或 Windows 管理員權限。
- 不因此讓 SCADA 服務或一般使用者取得更高的 Windows 權限。

**Non-Goals:**

- 不在畫面設定對外連線、連接埠或防火牆。
- 不從其他電腦啟動已停止的 SCADA；服務停止時網頁本來就無法使用。
- 不驗證主機使用者的身分。使用者已接受能使用主機的人都能結束 SCADA。

## Decisions

### 1. API

| 方法與路徑 | 用途 | 權限 |
| --- | --- | --- |
| `GET /api/host-status` | 狀態、啟動時間、內外網位址、連接埠、授權點數、試用剩餘、是否自動啟動、可否由系統控制 | 工程人員，或主機本機直接連線 |
| `POST /api/server-restarts` | 重新啟動，回 202 | 工程人員 |
| `PUT /api/startup-setting` | 開機自動啟動 | 工程人員 |
| `POST /api/trials` | 再次啟用試用；仍可執行時回 409 | 任何有效登入，不含訪客 |

本機判斷使用 `RequestOrigin.SourceOf`：來源為回送位址且不是外部入口。外部入口也從本機連入，但會標記為 `External`，不會被當成本機。授權 API 維持 `/api/licensing`。

工作階段到期時沿用既有的 `sessionExpired` 與重新登入流程。稽核由既有的 `AuditMiddleware` 記錄；最近操作由稽核紀錄篩選，不另建資料表。

`POST /api/trials` 在 `LicenseWorker` 既有的 `turn` 鎖內先更新授權狀態，再判斷並重設 `TrialClock`，同時啟用時只有一次成功。前端收到 409 時重新讀取狀態，不顯示錯誤。

### 2. 開機自動啟動由開機工作判斷，不改服務的啟動類型

安裝時服務設為手動啟動，另建一個開機時以 SYSTEM 執行的 Windows 排程工作，執行 `Scada.Server.exe setup start-at-boot`：讀取 `%ProgramData%\SCADA\startup\startup.json`，為開啟、遺失或無法讀取時啟動服務。該檔由 SCADA 服務寫入，一般使用者只能讀取，內容只當作布林值使用。

- 不讓 SCADA 服務修改自己的啟動類型：所需的 `SERVICE_CHANGE_CONFIG` 也能改變執行檔與執行帳號，等於給予 SYSTEM 權限。
- 不維持服務自動啟動再自行結束：無法可靠分辨開機、人員啟動與異常恢復。
- 不由圖示程式啟動：要有人登入 Windows 才會執行，不符合停在登入畫面也要監控。

設定存檔案而不是資料庫，因為開機工作與圖示程式要在 SCADA 執行前讀取。寫入先寫暫存檔再取代。

### 3. 重新啟動

網頁：伺服器正常關閉後以非零代碼結束，由服務的異常恢復設定重新啟動，因此需設定非當機停止也套用恢復。這樣服務不需要啟動或停止自己的權限。Windows 服務是否回報該代碼須以真實服務驗證；若沒有，於服務生命週期明確設定結束代碼。

圖示：以 `ServiceController` 停止、等待停止、再啟動。安裝時只對互動登入的使用者（`INTERACTIVE`）增加查詢、啟動與停止權限，不含變更設定。由圖示結束為正常停止，不會觸發異常恢復。

結束 SCADA 不停止 PostgreSQL 服務；它只接受本機連線，下次啟動可直接使用。

### 4. 圖示程式

- 狀態判斷、提示文字、選單內容與啟動參數為不依賴視窗的純函式，以單元測試驗證；`TrayApplication` 只負責顯示與呼叫。
- 啟動參數：`--open` 供捷徑使用，必要時啟動服務，待可用後開啟網頁；`--at-logon` 供登入時使用，自動啟動關閉且服務已停止時直接結束。
- 同一個 Windows 工作階段以具名的同步物件限制一個執行個體，再次開啟捷徑時通知既有的執行個體開啟網頁。
- `NotifyIcon` 提示有長度限制，只放執行狀態；詳細資訊放在選單的停用文字項目。

### 5. 連線資訊

內網位址取目前啟用的網路介面的 IPv4，排除回送、自動配置（169.254/16）與不在核准內部網段的位址。連接埠取伺服器實際監聽的 HTTPS 位址。對外 IP 取 `Deployment:Proxy:PublicIp`，沒有設定即為未開放；主機通常無法自行得知路由器的公網 IP，也不向外部服務查詢。對外入口固定使用 443。

內網網址只在伺服器確實接受內網連線時列出；只監聽本機時顯示「未開放」，不列出連不上的網址。開發環境沒有 HTTPS 時顯示實際監聽的位址，並標示不是安裝版。

### 6. 前端

系統設定頁放在 `features/system-settings`，由 `app` 層把 `features/licensing` 的授權區塊傳入，避免功能之間直接依賴。`RunStatusNotice` 增加再次啟用按鈕，頁首與系統設定頁共用同一個確認與送出流程。`/engineering/license` 轉址到 `/engineering/system`。

重新啟動後，畫面沿用「伺服器重新啟動後恢復顯示」的既有行為：訪客畫面自動恢復，登入的畫面重新登入。

「主機與授權」以橫跨內容區的伺服器狀態區作為第一層，將狀態文字放大至 28 px，並把執行時間、重新啟動按鈕與限制說明放在相鄰位置。下方將開機開關與內外網連線資訊合為「主機設定」，以有分隔的設定列顯示。授權保留獨立區塊，近期操作放在主機設定下方。窄版按伺服器狀態、主機設定、授權與試用、最近操作的順序呈現。三個分頁入口維持既有網址與鍵盤操作，視覺上使用同一組導覽列。

參考 [Design principles](https://developer.apple.com/design/human-interface-guidelines/design-principles/)、[Layout](https://developer.apple.com/design/human-interface-guidelines/layout) 與 [Toggles](https://developer.apple.com/design/human-interface-guidelines/toggles)。

## Risks / Trade-offs

- [關閉自動啟動後停電，現場無人發現監控停止] → 預設開啟，關閉前說明後果；設定無法讀取時視為開啟。
- [能使用主機的人都能結束 SCADA] → 使用者已接受；確認視窗說明影響，並記錄停止時間。Windows 服務停止時無法得知是哪位使用者，紀錄只標示「主機」。
- [唯讀帳號也能恢復試用，間接使排程與連動控制設備] → 使用者選擇所有登入的人都可啟用；啟用前說明並記錄帳號。
- [次數不限等於可持續免費使用] → 使用者的決定；每 2 小時仍需有人操作。
- [重新啟動、開機工作與服務權限只能在真實 Windows 服務上驗證] → 程式端以可替換介面測試，實機驗收列在 `add-windows-installer`。

## Migration Plan

1. 先交付試用再次啟用、系統設定頁與圖示程式；沒有以安裝版執行時，重新啟動與自動啟動停用並說明。
2. 安裝檔實作時加入服務權限、開機工作、捷徑與登入啟動，再於測試機驗收。
3. 資料庫遷移只新增一個稽核索引（`ix_audit_events_operation_occurred_at`，操作名稱＋發生時間），最近操作與上次啟停紀錄不掃過整份歷史。
