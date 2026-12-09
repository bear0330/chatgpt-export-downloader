# ChatGPT Export Downloader

在已登入 ChatGPT 的瀏覽器中，分段下載 OpenAI 官方資料匯出的 ZIP 檔案，並在解壓縮後將對話轉換為獨立的 Markdown 檔案。適合一般瀏覽器下載大型備份時容易中斷的情況。

下載階段不需要安裝 Python、瀏覽器擴充功能或其他下載工具，也不需要手動匯出 Cookie。Markdown 轉換階段需要 Python 3.8 或更新版本，不需安裝第三方 Python 套件。

## 完整流程

**申請資料匯出 → 分段下載 ZIP → 驗證並解壓縮 ZIP → 執行 Python → 每個對話輸出為獨立的 Markdown 檔案。**

本專案包含兩個獨立工具：

| 檔案 | 用途 |
| --- | --- |
| [chatgpt-export-downloader.js](./chatgpt-export-downloader.js) | 在瀏覽器內下載及續傳 ZIP |
| [split_conversations_md.py](./split_conversations_md.py) | 在本機將已解壓縮的對話轉成 Markdown |

## 功能

- 執行時跳出網址輸入視窗，不必修改原始碼。
- 使用目前瀏覽器的登入狀態下載。
- 每次請求 32 MiB（32 × 1024 × 1024 bytes），每個完整區塊獨立寫入磁碟。
- 支援斷點續傳，每個區塊失敗時最多額外重試 5 次。
- 顯示已下載大小及進度百分比。
- 驗證 HTTP 206、Content-Range 和每個區塊的長度。

## 使用需求

- 桌面版 Microsoft Edge 或 Google Chrome（需支援 File System Access API 的 `showSaveFilePicker()`）。
- 已登入申請資料匯出的 ChatGPT 帳號。
- OpenAI 寄出的有效資料匯出下載網址。
- 伺服器必須支援 HTTP Range 分段下載。
- 足夠的磁碟空間；大型檔案寫入時可能需要額外暫存空間。

## 第一階段：下載 ZIP

1. 在 ChatGPT 的 **設定 → 資料控制 → 匯出資料** 申請備份。
2. 收到匯出通知 Email 後，複製 ZIP 的完整下載網址。
3. 開啟 [chatgpt-export-downloader.js 原始碼](https://raw.githubusercontent.com/bear0330/chatgpt-export-downloader/main/chatgpt-export-downloader.js)，檢視並複製整份 JavaScript。
4. 回到已登入的 [chatgpt.com](https://chatgpt.com/) 網頁，按 `F12`（或 `Ctrl+Shift+J`），切換至 **Console（主控台）**。確認是在 ChatGPT 網頁的頂層執行環境，而不是 GitHub、下載頁或內嵌 iframe。
5. 將整份 JavaScript 貼到 Console 並按 Enter。請先閱讀程式碼，只執行自己信任的程式；若瀏覽器顯示貼上安全警告，請勿在不了解程式內容時解除保護。
6. 在跳出的「請貼上完整的 ChatGPT ZIP 下載網址」視窗中貼上 Email 內的純網址（保留所有查詢參數），按確定。不需要修改任何程式碼。
7. 網頁右上角會出現 **ChatGPT ZIP 下載器**，點擊 **開始下載 / 選擇檔案續傳**。
8. 選擇 ZIP 儲存位置。首次下載請使用新的檔名，例如 `chatgpt-export.zip`。
9. 保持該網頁開啟，等待下載進度達到 100%。完成後請使用 7-Zip 等工具測試 ZIP 完整性。

> 請直接點擊網頁上的下載按鈕，讓瀏覽器以使用者操作觸發檔案選擇器；不要從 Console 直接呼叫 `showSaveFilePicker()`。

## 斷點續傳

若下載中斷，已成功提交的區塊通常會保留在磁碟中。

1. 不要刪除未完成的 ZIP。
2. 若下載面板仍在，可直接再次點擊下載按鈕；若已關閉或重新整理網頁，重新執行 Script，輸入原本仍有效的下載網址。
3. 選擇同一份未完成的 ZIP，確認瀏覽器的覆蓋提示。
4. 程式會依檔案大小向下對齊至 32 MiB 邊界，從該位置重新下載剩餘資料。

**務必確認是同一份匯出檔案。** 目前程式只依據檔案長度及 HTTP Range 驗證續傳位置，沒有比對 ETag、檔案雜湊或既有區塊內容。不同次匯出產生的 ZIP 不可混合續傳，即使檔案大小相同。

## 常見問題

| 訊息或現象 | 處理方式 |
| --- | --- |
| HTTP 401 / 403 / 404 | 確認登入正確帳號、網址完整且仍有效。必要時重新申請資料匯出，並另存為新的 ZIP。 |
| HTTP 200，而非 206 | 伺服器未接受 Range 請求；目前版本不支援改用整檔下載。 |
| Content-Range 不符 | 程式停止以避免寫入錯誤區塊。請檢查下載網址及伺服器回應。 |
| SecurityError / Must be handling a user gesture | 請從 ChatGPT 頁面右上角的下載按鈕開啟儲存視窗，並確認使用支援此 API 的瀏覽器。 |
| Failed to fetch / 連線中斷 | 程式會對區塊下載自動重試。若仍失敗，保留現有 ZIP，確認連線與網址後再續傳。 |
| 檔案大小已相符 | 只代表長度一致，不代表 ZIP 完整；請執行壓縮檔測試。 |
| ZIP 無法解壓縮 | 使用支援 ZIP64 的新版 7-Zip 測試，確認是否下載完整或檔案損壞。 |

Windows 使用 7-Zip 測試（PowerShell）：

```powershell
& "C:\Program Files\7-Zip\7z.exe" t ".\chatgpt-export.zip"
```

若顯示 `Everything is Ok`，表示壓縮檔通過該工具的完整性測試。

## 第二階段：解壓縮並轉換成 Markdown

1. 確認 ZIP 已下載完成，並使用 7-Zip 等支援 ZIP64 的工具測試及解壓縮到一個新資料夾。
2. [下載 split_conversations_md.py（Raw）](https://raw.githubusercontent.com/bear0330/chatgpt-export-downloader/main/split_conversations_md.py)，將它存放到解壓縮後含有 `conversations.json` 或 `conversations-*.json` 的資料夾內。不要放在外層 ZIP 所在目錄。
3. 在該資料夾開啟 PowerShell（可在檔案總管網址列輸入 `powershell`），執行：

```powershell
python .\split_conversations_md.py
```

若 Windows 使用 Python Launcher，也可以執行：

```powershell
py -3 .\split_conversations_md.py
```

程式會自動讀取與 Python 檔案同一目錄的 JSON，建立 `conversations_md` 資料夾，不需額外指定參數。每個成功轉換的對話都會產生一份 UTF-8 編碼的 `.md` 檔案。

### 資料夾結構範例

```text
chatgpt-export/
├── chat.html
├── conversations.json             # 舊版匯出
├── conversation_asset_file_names.json  # 若匯出包含此檔
├── split_conversations_md.py
├── ...                            # 原始圖片及附件
└── conversations_md/              # 執行後自動建立
    ├── 對話標題.md
    ├── 另一個對話.md
    └── 對話標題 (2).md
```

新版匯出可能使用 `conversations-000.json`、`conversations-001.json` 等分片，程式亦可讀取；若同時存在 `conversations.json`，會優先使用單一檔案。

### Markdown 轉換說明與限制

- 以對話標題命名，清理部分 Windows 檔名限制，並避免同一次執行中同名對話互相覆蓋。
- 依 `current_node` 回溯目前的對話分支並按順序輸出；其他分支不會獨立輸出。
- 若 `chat.html` 含有可解析的附件對應資料，會在 Markdown 中建立指向原始匯出附件的相對連結，並在可用時使用原始附件名稱。附件並不會重新複製或下載，因此請保留解壓縮後的原始目錄結構。
- 全程使用 Python 標準函式庫在本機轉換，不需網路連線。
- 目前會將對話 JSON 載入記憶體；大型匯出可能需要較多 RAM。
- 重新執行可能覆蓋既有同名 Markdown，請先備份已自行編輯的檔案。
- 若顯示 `No conversations.json or conversations-*.json files found`，請確認 Python 檔案和對話 JSON 位於同一個資料夾。

## Markdown 轉換工具來源

`split_conversations_md.py` 改編自 [matyig/chatgpt-export-tools](https://github.com/matyig/chatgpt-export-tools)，原作者為 Gabor Matyi。本專案收錄 bear0330 修復及修改後的版本。原始專案採用 MIT License，原作者的版權聲明與授權全文保留於 [LICENSE-chatgpt-export-tools](./LICENSE-chatgpt-export-tools)。

## 隱私及限制

- 下載器及 Markdown 轉換器均為非官方工具，沒有第三方相依套件、遙測或將備份上傳至其他服務的功能。
- 下載網址在執行時輸入，保存在程式的記憶體變數中，不會由本程式寫入 GitHub、LocalStorage 或其他持久儲存。
- 請勿公開分享含簽章的下載網址、Cookie 或帶有認證資訊的 Console / Network 紀錄。
- 依賴 ChatGPT 目前的下載端點 `/backend-api/estuary/content`、有效的登入狀態和 HTTP Range 支援；若服務端變更，可能無法使用。
- 每次提交區塊時，瀏覽器可能需要複製已有檔案至暫存檔；數 GB 的 ZIP 可能因此增加磁碟 I/O 和耗時。
- 沒有內建整檔 checksum、ZIP CRC 或檔案完整性測試；請自行驗證下載結果。
- JavaScript 負責下載原始備份，Python 負責轉換 Markdown；ZIP 解壓縮須自行完成。

