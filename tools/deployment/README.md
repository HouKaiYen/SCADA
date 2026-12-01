# Windows 服務發佈

在開發或建置端準備 .NET SDK、Node.js 與 PowerShell 7，再執行以下命令。輸出路徑須尚未存在。

```powershell
pwsh -File tools/deployment/Publish-WindowsServer.ps1 -OutputDirectory C:\Temp\ScadaServer
```

發佈內容包含 Windows x64 可執行檔、.NET 執行環境與 React 資源。服務名稱為 SCADA，服務模式會以可執行檔所在目錄讀取部署資源。PostgreSQL 連線由部署端提供。

可設定 `SCADA_BDD_SERVER_EXE` 為發佈可執行檔的絕對路徑，再以隔離的 PostgreSQL 測試庫執行 `npm --prefix web run test:bdd`。

此輸出是安裝包的應用程式來源，還需整合 PostgreSQL 離線安裝、Windows 服務註冊及重開機驗收。
