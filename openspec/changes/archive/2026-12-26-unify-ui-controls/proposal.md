## Why

圖控上方的開關型虛擬按鍵看起來像一般按鈕，與設備卡片的開關不同。盤點後發現開關、警報級別標籤、切換列、彈出視窗與移除鈕都有多處各自製作，外觀與操作方式不一致，也難以一次修改。

## What Changes

- 開關、警報級別標籤、切換列、彈出視窗、移除與關閉鈕各有一個共用組件，全站改用它們。
- 加入檢查，防止之後再各自製作。

## Capabilities

### New Capabilities

- `shared-ui-controls`: 全站操作元件的一致外觀與操作方式。

### Modified Capabilities

- `virtual-buttons`: 圖控上的開關型按鍵使用統一的開關。

## Impact

- 前端：`shared/ui` 與使用這些元件的畫面。後端、接口與資料不變，功能行為不變。
