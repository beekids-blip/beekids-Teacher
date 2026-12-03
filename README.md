# Bee Kids 協作網站
純靜態網站（HTML / CSS / JS），不需要建置，可直接用 GitHub Pages 發佈。

## 結構
- `assets`：全站可通用的設定、工具和樣式
    -  `site.css`：全站樣式（色彩在最上方 `:root`）
    -  `site.js`：選單、麵包屑、本頁目錄、頁尾；**選單項目都在檔案開頭的 `NAV`**
    -  `links.js`：全站連結管理
    -  `status.js`：載入中提示
-  網頁設定：單獨使用之樣式放置於該資料夾中的set
    -  `index.html`：首頁
    -  `volunteers`：義工
    -  `children`  ：兒童
    -  `projescts` ：活動
