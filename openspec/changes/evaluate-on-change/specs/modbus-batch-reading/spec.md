## ADDED Requirements

### Requirement: 採集期間保持 TCP 連線

採集中的 Modbus TCP 連線 SHALL 在各輪之間保持開啟，不每輪重新連線。連線停用、刪除、變更設定或停止採集時 SHALL 關閉。設備主動關閉連線時 SHALL 重新連線並讀取，不遺失該輪讀值。Modbus RTU 匯流排 SHALL 維持每輪讀完即放開序列埠。

#### Scenario: 連續採集

- **WHEN** 同一條 Modbus TCP 連線連續採集多輪
- **THEN** 各輪沿用同一條連線

#### Scenario: 停用連線

- **WHEN** 工程人員停用採集中的連線
- **THEN** 系統關閉該連線

#### Scenario: 設備主動關閉連線

- **WHEN** 設備在兩輪之間關閉連線
- **THEN** 系統重新連線並取得該輪讀值
