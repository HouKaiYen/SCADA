# record-export Specification

## Purpose

讓使用者把查到的操作、數值、登入、設定變更、警報等紀錄與管理報表，存成 Excel、CSV 或 JSON 檔案，交給業主、稽核與維護人員使用。

## Requirements

### Requirement: 紀錄匯出與格式選擇

操作、控制衝突、數值清單、數值曲線、登入、設定變更與警報歷史 SHALL 都提供匯出，並可選擇 Excel（.xlsx）、CSV 或 JSON。各頁的按鈕位置與操作 SHALL 相同。檔名 SHALL 包含紀錄名稱與匯出時間。

#### Scenario: 選擇格式

- **WHEN** 使用者在操作紀錄按下匯出並選擇 CSV
- **THEN** 下載 CSV 檔，以 Excel 開啟時中文正常顯示

#### Scenario: 沒有紀錄

- **WHEN** 目前條件沒有任何紀錄
- **THEN** 匯出不能使用，並說明沒有可匯出的紀錄

### Requirement: 匯出範圍

匯出 SHALL 包含目前篩選條件的全部結果，包括畫面上尚未載入的，SHALL NOT 包含按下匯出後才發生的紀錄。超過 100,000 筆時 SHALL NOT 產生檔案，並請使用者縮小範圍。讀取期間 SHALL 顯示進度並可取消；讀取失敗時 SHALL NOT 產生不完整的檔案。

#### Scenario: 畫面只載入一部分

- **WHEN** 條件符合 350 筆，畫面只載入前 50 筆，使用者匯出
- **THEN** 檔案有 350 筆，順序與畫面相同

#### Scenario: 筆數過多

- **WHEN** 條件符合超過 100,000 筆
- **THEN** 不產生檔案，提示縮小期間或條件

#### Scenario: 讀取途中失敗

- **WHEN** 讀取到一半連線中斷
- **THEN** 顯示匯出失敗，不下載檔案

### Requirement: 匯出內容

欄位名稱與文字 SHALL 與畫面一致。Excel 的數值與時間 SHALL 可直接計算與排序。以等號等符號開頭的文字 SHALL NOT 被當成公式。數值 SHALL 標示單位。

#### Scenario: 數值可加總

- **WHEN** 使用者以 Excel 開啟匯出的溫度紀錄
- **THEN** 數值欄可直接計算平均，時間欄可排序

#### Scenario: 名稱以等號開頭

- **WHEN** 設備名稱為「=1+1」
- **THEN** Excel 與 CSV 都顯示原本的文字，不會計算

### Requirement: 匯出權限與紀錄

匯出 SHALL 只包含帳號可查看的內容。未登入者與登入到期後僅供查看的使用者 SHALL NOT 能匯出，並提示重新登入。每次匯出 SHALL 留下操作紀錄，包含內容名稱、格式與筆數。

#### Scenario: 匯出留下紀錄

- **WHEN** 使用者匯出 350 筆警報歷史為 Excel
- **THEN** 設定變更紀錄出現該使用者匯出警報歷史、Excel、350 筆

#### Scenario: 登入到期

- **WHEN** 登入已到期的使用者按下匯出
- **THEN** 提示重新登入，不產生檔案
