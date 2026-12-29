# Windows 服務發佈

需在獨立主機、跨網段或接實體設備執行的項目列於 [Windows 現場驗收清單](acceptance-checklist.md)。

在開發或建置端準備 .NET SDK、Node.js 與 PowerShell 7，再執行以下命令。輸出路徑須尚未存在。

```powershell
pwsh -File tools/deployment/Publish-WindowsServer.ps1 -OutputDirectory C:\Temp\ScadaServer
```

發佈內容包含 Windows x64 可執行檔、.NET 執行環境與 React 資源。服務名稱為 SCADA，服務模式會以可執行檔所在目錄讀取部署資源。PostgreSQL 連線由部署端提供。

BACnet/IP 使用 BACnet 4.0.0。散布時須保留其 MIT 授權全文及版權聲明，Windows 發佈內容會包含 `Licenses/BACnet-4.0.0.txt`。[原始授權](https://github.com/ela-compil/BACnet/blob/v4.0.0/LICENSE)

前端隨 Web 資源離線散布 React Router、TanStack Query、SignalR 用戶端（`@microsoft/signalr`）與 openapi-fetch，皆為 MIT 授權。Windows 發佈內容於 `Licenses/` 保留各自的授權全文：`React-Router-LICENSE.txt`、`TanStack-Query-LICENSE.txt`、`SignalR-LICENSE.txt`、`openapi-fetch-LICENSE.txt`。

可設定 `SCADA_BDD_SERVER_EXE` 為發佈可執行檔的絕對路徑，再以隔離的 PostgreSQL 測試庫執行 `npm --prefix web run test:bdd`。

Windows 發佈檔內的 `tray/Scada.Tray.exe` 供登入後的通知區使用。它會核對 `SCADA` 服務及健康檢查，並以圖示與文字顯示啟動中、正常或異常。雙擊圖示或選擇「開啟 SCADA」可啟動預設瀏覽器。部署端可用 `--web-url` 指定操作網址，健康檢查預設使用該來源的 `/api/health`，亦可用 `--health-url` 分開指定。

固定公網 IP 部署由案場反向代理在 HTTPS 443 提供入口，使用涵蓋該 IP 的受信任憑證。啟用 SCADA 的代理模式時設定 `Deployment__Proxy__PublicIp`、`Deployment__Proxy__BackendPort` 與 `Deployment__Proxy__SharedKey`，後端會在 `127.0.0.1` 以 HTTP 監聽指定埠。共用金鑰須是 32 至 128 字元的隨機英數字，只配置於受保護的代理與服務設定。

隨附 `Caddyfile.scada` 作為固定 IPv4 入口範本，本機驗證使用 Caddy v2.11.9。案場另外準備驗過官方雜湊的 Caddy 執行檔。將 `SCADA_PROXY_PUBLIC_IP`、`SCADA_PROXY_BACKEND_PORT` 和 `SCADA_PROXY_SHARED_KEY` 設成與後端相同的值。另設定 `SCADA_PROXY_CERT_FILE`、`SCADA_PROXY_CERT_KEY_FILE` 及 `SCADA_PROXY_ALLOWED_CIDRS`。多個 CIDR 用空格分隔，後端也須透過 `Deployment__AllowedNetworks__0` 等設定相同範圍。代理使用案場提供的 PEM 憑證與私鑰，更新後需重新啟動代理以載入憑證。 `SCADA_PROXY_HTTPS_PORT` 省略時為 443。 [Caddy 官方發行檔](https://github.com/caddyserver/caddy/releases/tag/v2.11.9)

```powershell
caddy validate --config tools/deployment/Caddyfile.scada --adapter caddyfile
caddy run --config tools/deployment/Caddyfile.scada --adapter caddyfile
```

範本先清除客戶端傳來的代理資訊，再以 TCP 對端設定來源 IP，並限制轉送到明列的網站、API、SignalR 與 HLS 路徑。新增 API 或畫面網址時須同步更新清單，`web/tests/deployment/external-entry.test.mjs` 會核對清單與伺服器現況。能連到 API 不代表有權限，伺服器仍逐次檢查登入與角色。模擬器與健康檢查只限本機；初始管理員密碼也只能在主機本機更換，由伺服器檢查。代理關閉管理端口和 HTTP 轉址，並支援 WebSocket 升級。 [Caddy 代理設定](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

將上述 `SCADA_PROXY_*` 變數放進部署用的 Caddy 環境檔，每行一筆 `NAME=value`。含空白的值以雙引號括起。限制代理執行檔及設定目錄的寫入權限，並授予 Windows `LOCAL SERVICE` 必要的讀取權限，包含環境檔、憑證和私鑰。環境檔與私鑰須存放在案場的受保護目錄。完成後以管理員執行下列命令註冊開機工作。

```powershell
pwsh -File tools/deployment/Register-ScadaProxyStartup.ps1 -CaddyExecutable C:\SCADA\Proxy\caddy.exe -ConfigFile C:\SCADA\Proxy\Caddyfile.scada -EnvironmentFile C:\SCADA\Proxy\protected\proxy.env
```

加上 `-WhatIf` 可先驗證檔案及 Caddy 設定。註冊使用開機觸發的工作排程，帳號為 `LOCAL SERVICE`，無須互動登入。同名工作需要由維護人員另外管理。正式憑證、服務帳號讀取權限、開機及公網使用仍須按案場驗收。 [Microsoft 工作排程帳號](https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtaskprincipal)

## 免登入查看（值班螢幕）

工程人員可在「案場配置」的「免登入查看」勾選子系統並設定內部網段。預設沒有任何開放項目，所有人都要登入。訪客只能查看勾選的子系統，不能控制設備、確認警報、看攝影機或進工程區。

伺服器用「實際連進來的位址」判斷是否為內部網路。安裝時請確認下列事項：

- 路由器的對外轉發（port 轉發）只能指向對外入口（反向代理的 HTTPS 443），不可指向 SCADA 自己監聽的埠。經過對外入口的連線一律要登入。
- 有些路由器轉發時，會把外部使用者的位址換成路由器自己的位址。請把路由器位址加到「排除位址」。
- 內部網段只填現場電腦實際使用的範圍。VPN 使用的網段不會自動包含，需要讓 VPN 使用者免登入時才另外加入。
- 不要在伺服器上用 `netsh portproxy` 或其他本機轉發程式把外部連線轉給 SCADA，這樣外部使用者看起來會像伺服器本機。
- 啟用代理模式（設定了 `Deployment__Proxy__*`）時，SCADA 只監聽本機，其他電腦都要經過代理，因此一律要登入；只有伺服器本機可以免登入查看。要讓現場其他電腦免登入查看，這些電腦必須能直接以 HTTPS 連到 SCADA（不經代理模式）。

設定完成後，請分別從現場電腦和外部網路（例如手機行動網路）打開登入頁：現場應出現「免登入查看」按鈕，外部不可出現。

本機維護可直接使用回環 HTTP。部署時將 PostgreSQL 的監聽位址設定為本機回環，並將 `ConnectionStrings__Scada` 的 Host 設為本機回環或 `localhost`。本機服務的專用執行帳號及跨網段驗收沿用現場驗收清單。

在 PostgreSQL 服務與 SCADA 連線設定就緒後，使用管理員 PowerShell 7.3 以上版本註冊 SCADA。將下列 PostgreSQL 服務名稱換成部署主機上的實際名稱。

```powershell
./tools/deployment/Register-ScadaService.ps1 -ServerExecutable 'C:\SCADA\server\Scada.Server.exe' -PostgreSqlService postgresql
```

服務使用專用虛擬帳號 `NT SERVICE\SCADA`，開機時由 Windows 依 PostgreSQL 相依性啟動。部署時授予該帳號讀取程式與受保護設定的權限。可先以 `-WhatIf` 預覽。完整離線安裝與重開機驗收見現場驗收清單。

## 首次初始化資料庫

準備空白 PostgreSQL 資料庫，並以可建立資料表的帳號設定 SCADA 連線。服務第一次啟動會離線執行包內的 EF Core 遷移，建立資料表、設備分類與初始管理員。確認 `/api/health` 回報 `ready` 後，使用初始管理員登入。畫面會提醒更換初始密碼，可稍後在主機本機處理。

## 攝影機串流代理

建立警報規則時，將圖控路徑填成 `/events/<攝影機代號>` 以關聯已配置的攝影機。警報清單會依每筆事件開啟獨立頁面。播放器隨 Web 資源離線發佈，HLS.js 授權隨 Windows 輸出保留於 `Licenses/HLS.js-LICENSE.txt`。

攝影機與車廂監視器的來源由工程人員在「圖控」設定。SCADA 把設定加密存在資料庫，並透過只綁定本機的 MediaMTX 控制介面（預設 9997 埠，`CameraVideo__LocalApiPort`）建立 `scada-` 開頭的路徑；MediaMTX 重新啟動或設定變更後會自動恢復，其他路徑不受影響。錄影軟體與 SCADA 裝在同一台主機時，設定 `CameraVideo__AllowLocalSources=true` 才能使用本機位址，預設拒絕。加密金鑰可用 `DataProtection__KeysPath` 指定服務帳號專用目錄；金鑰遺失時需重新輸入攝影機密碼。

仍可用主機設定提供固定代號：SCADA 使用 `CameraVideo__Streams__<攝影機代號>` 對應 MediaMTX 的 HLS 路徑名稱，例如以 `CameraVideo__Streams__lobby=entrance` 提供 `/api/cameras/lobby/index.m3u8`。SCADA 只會連到本機回環位址，預設使用 8888 埠。可用 `CameraVideo__LocalHlsPort` 指定其他本機埠。MediaMTX 的 HLS 端點須綁定本機回環，使用一般 fMP4 HLS 並輸出同一路徑下的相對資源。遠端用戶透過 SCADA 的 HTTPS 入口登入並取得影像。

以固定代號提供的攝影機，RTSP 帳密須由部署端透過受保護的設定交給 MediaMTX。使用專用的唯讀攝影機帳號，限制 MediaMTX 設定與程序日誌的存取。完整 RTSP URL 屬於秘密，不可寫入 Git、SCADA 串流對照或散布包；URL 編碼不會加密帳密。攝影機支援時可使用 RTSPS 並驗證攝影機憑證。

MediaMTX 的 HLS 入口必須要求專用的 `scada-relay` 帳號。移除預設匿名讀取權限，僅允許本機回環上的中繼帳號讀取攝影機路徑與使用控制介面。把同一份獨立中繼密碼透過受保護的服務設定提供給 MediaMTX 和 SCADA 的 `CameraVideo__RelayPassword`，缺少有效密碼時 SCADA 會拒絕轉發。停用不使用的 MediaMTX 輸出，控制介面只能綁定本機回環，並由設備網段 ACL 限制攝影機或 NVR 的 RTSP 入口只能由核准的中繼主機存取。配置後驗證直接連入 MediaMTX 或攝影機的非中繼端均無法播放。

離線包內的 `mediamtx/mediamtx.template.yml` 已設定本機 HLS、fMP4、本機控制介面，並停用其他監聽服務。使用 MediaMTX 啟動環境的 `MTX_AUTHINTERNALUSERS_0_PASS` 傳入中繼密碼。需要固定代號時，用 `MTX_PATHS_ENTRANCE_SOURCE` 提供 RTSP 來源，再由 SCADA 的 `CameraVideo__Streams__lobby` 指向 `entrance`。實際啟動前可先執行 `mediamtx.exe --validate-conf=mediamtx.template.yml` 檢查設定。[MediaMTX 設定參考](https://mediamtx.org/docs/references/configuration-file)

本機整合測試使用 FFmpeg 產生測試圖案，透過受控的回環 RTSP 來源驗證 MediaMTX 轉發、SCADA 授權、fMP4 影像和斷線回應。將 `SCADA_BDD_SERVER_EXE`、`SCADA_MEDIAMTX_EXE`、`SCADA_FFMPEG_EXE` 設成各自的執行檔路徑，將 `ConnectionStrings__Scada` 指向新的隔離資料庫，再執行 `node web/tests/api/camera-mediamtx.mjs`。FFmpeg 只用於測試。

## 組裝離線安裝素材

準備可重新散布的 Windows x64 PostgreSQL 二進位檔，其目錄含 bin、lib 與 share。另解壓 [MediaMTX v1.21.4 Windows x64 官方發行包](https://github.com/bluenviron/mediamtx/releases/tag/v1.21.4)，保留 `mediamtx.exe` 與 MIT 授權全文 `LICENSE`。將兩組依賴與 SCADA 發佈檔組裝成 ZIP。

```powershell
pwsh -File tools/deployment/New-WindowsOfflineBundle.ps1 -ServerDirectory C:\Temp\ScadaServer -PostgreSqlDirectory C:\Temp\PostgreSQL -MediaMtxDirectory C:\Temp\MediaMTX -OutputFile C:\Temp\SCADA-offline.zip
```

ZIP 內含 `server`、`postgresql`、`mediamtx` 和 `manifest.json`，逐檔列出 SHA-256 與大小。MediaMTX 只收錄執行檔、授權原文與 SCADA 設定範本，部署現場的串流設定與密碼另由服務環境注入。此素材包提供安裝程式的輸入。

### 離線套件簽章

發布端以獨立保管的 RSA 私鑰簽署 ZIP 完整內容，以 RSA-PSS 與 SHA-256 產生二進位 `.sig`。案場以事先配置的發布公鑰驗證。公鑰須從受信任的部署設定取得，避免由同一套件提供。發布簽章金鑰與離線點位授權金鑰應分開。

```powershell
pwsh -File tools/deployment/New-OfflineBundleSignature.ps1 -Bundle SCADA-offline.zip -PrivateKeyFile release-private.pem -SignatureFile SCADA-offline.zip.sig
pwsh -File tools/deployment/Test-OfflineBundleSignature.ps1 -Bundle SCADA-offline.zip -PublicKeyFile release-public.pem -SignatureFile SCADA-offline.zip.sig
```

驗證會檢查整份 ZIP。加上 `-VerifiedDirectory C:\Temp\ScadaVerified` 可在驗證後直接解壓同一份已開啟的套件，輸出路徑須為新目錄。

已有 PostgreSQL Windows 服務時，可在系統管理員的 PowerShell 7 中一次驗證套件、安置檔案並註冊 SCADA 自啟服務。

```powershell
pwsh -File tools/deployment/Install-WindowsOfflineScada.ps1 -Bundle SCADA-offline.zip -SignatureFile SCADA-offline.zip.sig -PublicKeyFile release-public.pem -InstallDirectory 'C:\Program Files\SCADA' -PostgreSqlService postgresql-x64-17
```

安裝目錄須為新目錄。服務註冊後依本文件設定資料庫連線與服務帳號權限，再啟動服務。若註冊失敗，已驗證的安裝檔案會留在安裝目錄，可排除錯誤後執行 `Register-ScadaService.ps1` 重試。更新回復流程仍待第 2.8 項整合。
