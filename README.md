# 🐷 存錢筒 PWA

兩個存錢筒：**劉朔齊的存錢筒**、**蘇怡恩的存錢筒**。
每按一次「存入 10 元」就存 10 元，也可以「提領」（以 10 元為單位）。
資料存在雲端，手機、平板、電腦打開都會即時同步，還能「加到主畫面」當 App 用。

## 免費雲端資料庫選擇

| 服務 | 免費額度 | 即時同步 | 難易度 | 適合 |
|---|---|---|---|---|
| **Firebase Realtime Database**（本專案使用） | 1 GB 儲存、每月 10 GB 傳輸，免信用卡 | ✅ 內建 | ⭐ 最簡單 | 小型同步 App，這個存錢筒綽綽有餘 |
| Firebase Firestore | 1 GB、每天 5 萬次讀取 / 2 萬次寫入 | ✅ 內建 | ⭐⭐ | 資料結構較複雜時 |
| Supabase（PostgreSQL） | 500 MB；**一週沒使用專案會被暫停** | ✅ Realtime | ⭐⭐ | 想用 SQL |
| Google 試算表 + Apps Script | 免費 | ❌ 要自己輪詢 | ⭐⭐⭐ | 想在試算表看紀錄 |

選 Firebase Realtime Database 的原因：免費、不會因為閒置被停用、內建即時同步和離線暫存（網路斷了照樣能按，連線後自動補上傳）。

## 設定步驟（約 10 分鐘）

### 1. 建立 Firebase 專案
1. 用 Google 帳號登入 <https://console.firebase.google.com>
2. 「建立專案」→ 取個名字（例如 `moneybox`）→ Google Analytics 可以關掉 → 建立

### 2. 建立 Realtime Database
1. 左邊選單「建構 → Realtime Database」→「建立資料庫」
2. 位置選 **新加坡（asia-southeast1）**，離台灣最近
3. 安全性規則先選「以鎖定模式啟動」
4. 建好後切到「規則」分頁，把 [database.rules.json](database.rules.json) 的內容整個貼上 →「發布」

### 3. 取得網頁設定
1. 專案總覽旁的齒輪 →「專案設定」→ 往下找「你的應用程式」→ 點 `</>`（網頁）圖示
2. 隨便取個暱稱 → 註冊（**不用**勾 Firebase Hosting）
3. 會看到一段 `const firebaseConfig = { ... }`，把大括號裡的內容複製到 [firebase-config.js](firebase-config.js)
4. 確認裡面有 `databaseURL`，沒有的話從 Realtime Database 頁面上方複製網址（`https://xxx-default-rtdb.asia-southeast1.firebasedatabase.app`）補上

### 4. 放上網路（PWA 必須用 HTTPS）
**GitHub Pages（免費）**
1. 在 GitHub 建一個新的 repository，把這個資料夾的所有檔案上傳
2. repository 的 Settings → Pages → Source 選 `main` 分支 → Save
3. 等一兩分鐘，網址會是 `https://你的帳號.github.io/repository名稱/`

或用 **Netlify Drop**：打開 <https://app.netlify.com/drop>，把整個資料夾拖進去就有網址。

### 5. 安裝到手機
- **iPhone**：用 Safari 打開網址 → 分享 →「加入主畫面」
- **Android**：用 Chrome 打開 → 右上選單 →「安裝應用程式」

## 本機測試
沒填 Firebase 設定時會進入「本機示範模式」（資料只存在這台瀏覽器）。

```powershell
python -m http.server 8080
```
然後打開 <http://localhost:8080>

## 資料結構
```
balances/
  liu: 120          ← 劉朔齊的餘額
  su:  80           ← 蘇怡恩的餘額
history/
  <自動 ID>: { bank: "liu", type: "deposit", amount: 10, ts: 1733... }
```
存提款用 Firebase transaction，兩台手機同時按也不會算錯；規則限制餘額不能變負數、必須是 10 的倍數，紀錄只能新增不能修改。

## 注意
- 目前沒有登入功能，**知道網址的人都能存提款**。網址只分享給家人就好。之後若要加上密碼或 Google 登入，可以用 Firebase Authentication。
- 修改程式後，把 [sw.js](sw.js) 最上面的 `moneybox-v1` 改成 `v2`、`v3`…，已安裝的手機才會更新。
