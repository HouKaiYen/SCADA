# SCADA 儲存庫協作規範

## 規格與實作流程（OpenSpec＋superpowers）

OpenSpec 管規格與任務，superpowers 管每項任務的執行方式。設計與計畫只寫在 OpenSpec，不另寫 `docs/superpowers/specs/` 或 superpowers 計畫檔。

1. 需求與設計：用 brainstorming 對話釐清；畫面需求直接在實際畫面實作與驗證，除非使用者指定，不另做試用 HTML。需求確定後寫 OpenSpec change（proposal、design、spec、tasks）。
2. 規格檢查：提交規格前執行 `openspec validate --all --strict`，並搜尋其他進行中的 change（排除 archive），找出重複的 API、功能或相反的決策。有衝突時列選項請使用者決定，再一併更新相關 change。
3. 實作：以 `openspec-apply-change` 依 `tasks.md` 順序逐項進行，`tasks.md` 即計畫；單項過大時在當次對話拆小步驟，不另寫計畫檔。
4. 每項任務內：
   - 依 `superpowers:test-driven-development` 先把對應的規格情境寫成失敗的測試，再實作與重構。
   - 測試失敗或行為異常時，先依 `superpowers:systematic-debugging` 找根因再修。
   - 宣告完成前依 `superpowers:verification-before-completion` 實際執行任務列出的檢查並確認結果。
   - 勾選 `tasks.md` 該項，與程式、測試同一筆提交。
5. 實作中發現規格不對：先以 `openspec-update-change` 修改規格並重做第 2 步檢查，再繼續實作。
6. 多項任務：彼此獨立的任務可用 `superpowers:subagent-driven-development` 或 `superpowers:dispatching-parallel-agents` 平行進行；有先後依賴的依序完成並提交。
7. 收尾：以 `superpowers:requesting-code-review` 審查，審查時逐條對照 spec 需求是否都有測試；以 `superpowers:finishing-a-development-branch` 決定整合方式（推送、PR、合併各需授權）；合併後以 `openspec-archive-change` 歸檔，把 delta 併入 `openspec/specs/`。

## 自主本機提交

- 在 Gitflow 對應工作分支完成可獨立審閱的工作，且相關建置、檢查或測試皆通過後，自行建立本機提交。
- 每筆提交只涵蓋一個可獨立驗證的功能、修正或重構。該功能所需的程式、資料庫遷移、測試與 OpenSpec 任務紀錄一起提交。無關的格式整理及其他變更另行提交。
- 依實際依賴排序。以離線授權為例，先提交離線發證與簽章匯入，再提交點位額度與批次啟用。每筆都應能在父提交的基礎上建置並通過對應檢查。若差異須合在一起才有可驗證的行為，在正文說明原因。
- 共用檔案若包含多項功能，按差異分批暫存，並檢查索引是否只包含該筆提交的目的。

- 暫存前查看目前分支、工作區狀態、已暫存差異及本次變更。只明確暫存本次範圍的檔案或可安全分離的差異。無法安全分離時，保留索引和工作區並回報。
- 提交前執行暫存差異檢查，依現有 Git hook 與提交訊息規範處理。提交後確認提交 ID、內容及剩餘變更，並在工作摘要回報。
- 遠端推送、建立 PR、建立標籤及合併各自依既有授權流程處理。

## 提交訊息

- 人工與代理撰寫的新提交，以繁體中文撰寫標題摘要與正文。標題沿用 `type(scope): 摘要`，例如 `feat(scada): 新增即時告警通知`。
- 正文可省略。技術術語、識別字、路徑及票號可保留原文。Git 自動產生的合併、還原與修訂訊息可沿用原格式。
- 語言由本協作規範約定，Git hook 繼續檢查標題格式。

## C# 介面

- 在需要替換外部依賴、定義跨模組契約或隔離測試時引入小型介面。由使用端定義所需操作，透過建構函式注入，在組合處註冊實作。模組內部的具體服務和 DTO 可直接使用具體型別。
