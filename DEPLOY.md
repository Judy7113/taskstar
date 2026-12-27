# 部署到 GitHub Pages

網站需要根目錄的 `index.html`、`style.css`、`game.js`、`config.js`，以及整個 `img/` 資料夾。

1. 如果改過 `src/`，先執行 `npm install` 和 `npm run build`。
2. 把變更提交並推送到 GitHub。`node_modules/` 已被忽略，不用上傳。
3. 在 repo 的 Settings → Pages，選 Deploy from a branch，分支 `main`、資料夾 `/ (root)`。

本機預覽：`python -m http.server 8767`，再開啟 <http://localhost:8767>。

線上帳號（登入、雲端存檔、好友連線）要另外打開，步驟在 [supabase/設定步驟.md](supabase/設定步驟.md)。
