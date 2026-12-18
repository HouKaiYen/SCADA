# realtime-monitoring Specification

## Purpose

讓 Web 與未來的手機客戶端能即時收到所開啟圖控頁面的授權點位變更，並在首次載入或重新連線時恢復完整且一致的頁面狀態。

## Requirements

### Requirement: Authorized page subscriptions

即時介面 SHALL 只向訂閱該頁且具備讀取權限的連線傳送頁面目前引用的點位。登出、權限收回或離開訂閱後 SHALL 停止該連線的後續頁面推送。

#### Scenario: Subscription cannot bypass access

- **WHEN** 使用者未登入或無權瀏覽指定圖控頁面
- **THEN** 訂閱失敗且連線不會收到該頁面的點位資料

#### Scenario: Authorization or page references change

- **WHEN** 使用者的頁面權限遭撤銷或該頁面移除某個點位
- **THEN** 不再向該連線傳送已無權存取的點位資料

### Requirement: Scoped point updates

訂閱 SHALL 推送該頁面點位的值或品質變更，包含點位 ID、值、品質及採樣時間。其他頁面的變動 SHALL 無需觸發此頁的快照請求。

#### Scenario: Two pages subscribe to separate points

- **WHEN** 兩個客戶端各自訂閱不同頁面且其中一頁的點位發生變化
- **THEN** 該頁客戶端收到點位差異，另一頁客戶端不會收到該差異

### Requirement: Snapshot synchronization

HTTP SHALL 提供圖控最新狀態以支援首次載入與重連。快照與即時事件 SHALL 提供足夠的順序資訊，讓客戶端以較新的狀態收斂。

#### Scenario: Update arrives during snapshot load

- **WHEN** 訂閱建立後、快照讀取完成前收到點位差異
- **THEN** 客戶端可合併兩者且較舊的狀態不會覆蓋較新的狀態

#### Scenario: Connection drops during an update

- **WHEN** 客戶端斷線期間有點位變更並重新建立連線
- **THEN** 客戶端重新訂閱及讀取快照後可恢復最新狀態

### Requirement: Existing monitoring contracts

現有 HTTP 路由與 SignalR 通知 SHALL 繼續供現有客戶端使用。啟用頁面訂閱的客戶端 SHALL 可停止接收舊版全域點位通知，同時保留警報通知。

#### Scenario: Both generations connect

- **WHEN** 舊客戶端使用全域通知且新客戶端啟用頁面訂閱
- **THEN** 兩者依各自契約更新畫面，而且都可以接收警報通知
