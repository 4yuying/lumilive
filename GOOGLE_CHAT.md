# 在 LumiLive 啟用 YouTube 直播留言

尚未設定時，可以在 [LumiLive 歌回](https://lumilive-concert.vercel.app/#DD882w-CWFI) 打開「設定 → 試看前排留言」。這些範例只在此裝置顯示。原本的 YouTube 聊天室和連結仍可使用。

## 1．設定 Google 專案

1. 用管理網站的 Google 帳戶開啟 [Google Cloud Console](https://console.cloud.google.com/)，建立或選取 LumiLive 的專案。接下來都使用同一個專案。
2. 開啟 [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)，按「啟用」。
3. 到 [Google Auth Platform 的 Branding](https://console.cloud.google.com/auth/branding)。第一次設定請按「開始使用」，填寫應用程式名稱 LumiLive、使用者支援信箱和開發人員聯絡信箱。請用有人收信的信箱，網站隱私權政策會引導觀眾透過這個信箱聯絡你。
4. 在 [Audience](https://console.cloud.google.com/auth/audience) 選 External。先保持 Testing，在 Test users 加入自己要登入測試的 Google 帳戶。
5. 在 [Data Access](https://console.cloud.google.com/auth/scopes) 選 Add or remove scopes。搜尋並加入下方範圍，儲存變更。

```text
https://www.googleapis.com/auth/youtube.force-ssl
```

這是 [YouTube 發送直播留言](https://developers.google.com/youtube/data/reference/rest/v3/liveChatMessages/insert)接受的範圍之一，也能[讀取直播留言](https://developers.google.com/youtube/data/reference/rest/v3/liveChatMessages/list)。Google 的授權說明涵蓋其他管理操作。LumiLive 用它確認頻道、查看直播狀態、顯示前排留言，並在觀眾按公開傳送或 Enter 後發言。

## 2．建立網站的公開 Client ID

1. 在 [Clients](https://console.cloud.google.com/auth/clients) 選 Create client，類型選 Web application（網頁應用程式）。
2. 在 Authorized JavaScript origins（已授權的 JavaScript 來源）新增正式網站來源。開發時再加兩筆 localhost 來源。每行分開填，請勿附加結尾斜線、影片編號或路徑。

```text
https://lumilive-concert.vercel.app
http://localhost
http://localhost:5197
```

3. 按 Create，複製以 `.apps.googleusercontent.com` 結尾的 **Client ID**。這個瀏覽器彈出視窗流程沒有伺服器回呼網址。直播發言只需公開 Client ID。請勿填寫 Client Secret。

**請勿將 Client Secret、密碼或存取權杖貼入聊天、程式碼或任何 VITE_ 變數。** 網頁建置後，訪客可以檢視 VITE_ 變數的值。

Google 的[網頁用戶端設定指南](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)說明了來源與通訊埠的填法。若本機使用不同的埠號，請照實際開啟網址調整。

## 3．在 Vercel 啟用

1. 從 [Vercel Dashboard](https://vercel.com/dashboard) 開啟 `lumilive-concert` 專案的 Settings → Environment Variables。
2. 新增名稱 `VITE_GOOGLE_CLIENT_ID`，值貼上剛才的公開 Client ID，套用範圍選 Production，按 Save。
3. 到 Deployments，找到目前的正式部署，從「…」選單按 Redeploy。等狀態顯示 Ready，再重新整理正式網站。[Vercel 的環境變數變更需重新部署](https://vercel.com/docs/environment-variables/managing-environment-variables)。

只想先測本機時，在專案的 `.env.local` 加上 `VITE_GOOGLE_CLIENT_ID=你的公開ClientID`，保留檔案原有設定，重新啟動開發伺服器。使用 `npm run dev -- --host localhost --port 5197 --strictPort` 可固定來源。測試用的公開 Client ID 也要與設定的來源相符。

## 4．從觀眾席發言

1. 開啟網站，點左下歌名，選「其他」。若已有個人歌單，先按「加歌」。貼上正在直播的 YouTube 網址，確認橫式或直式後按「加入並播放」。只有直播仍在進行且聊天室開放時才能公開發言。
2. 點上方對話泡泡，選「使用 Google 登入」。用已列入測試名單的帳戶授權，確認畫面上的發言頻道及收件直播。暱稱入場僅用於場館應援。
3. 開啟「顯示前排留言」後，部分近期文字留言會在虛擬觀眾頭上短暫出現。完整的聊天記錄、付費留言與特殊貼圖請看 YouTube 原生聊天室。
4. 收合側欄，按應援列的「發言」即可從座位打字。**按「公開傳送」或 Enter 會公開送到該場 YouTube 聊天室。** 若只是檢查版面，請不要送出。建議用自己管理的測試直播做端對端測試。
5. 按對話泡泡可關閉前排留言或解除授權。若分頁已關閉，也可到 [Google 帳戶權限](https://myaccount.google.com/permissions)移除存取權。已發佈的訊息由 YouTube 管理。

## 5．開放給其他觀眾之前

- 在 Branding 填寫[網站首頁](https://lumilive-concert.vercel.app/)和[隱私權政策與使用條款](https://lumilive-concert.vercel.app/privacy.html)，核對資料用途與聯絡方式。若 Google 要求驗證網域，請使用能在 Search Console 驗證擁有權的網域，並同步更新 JavaScript 來源及上述連結。
- 在 Google Auth Platform 確認應用程式發布狀態與需要的審查，依[敏感範圍驗證說明](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)準備用途說明和示範。Testing 期間僅限測試帳戶。
- 每個啟用前排留言的分頁都會使用專案的 YouTube Data API 配額。正式開放前請檢查配額用量。前排留言遵守 YouTube 回傳的讀取間隔，背景分頁暫停讀取。

## 排查問題

| 畫面狀況 | 建議檢查 |
| --- | --- |
| 只有 YouTube 入口 | 確認開的是直播場次、Client ID 填在 Production，且已重新部署。 |
| origin_mismatch | 核對網址的協定、主機與通訊埠。Vercel 預覽網址和正式網址是不同來源。 |
| access_denied | 確認登入帳戶在測試名單中，且已允許 YouTube 權限。 |
| 沒有輸入框 | 確認直播仍在進行、聊天室開放、帳戶已有 YouTube 頻道。 |
| 發言被拒絕 | 訂閱者或會員資格、慢速模式、禁言、審核與配額都可能影響發言。 |
| 無法確認送達 | 先去 YouTube 聊天室查看原訊息，避免重複送出。 |

## 公開時間軸查詢（選用）

這個功能和 Google 登入各自設定。沒有金鑰時，內建曲目、貼上時間軸、分享歌單與載入本機回放都可直接使用。

1. 用網站管理帳戶在同一個 Google 專案[啟用 YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)，到[憑證](https://console.cloud.google.com/apis/credentials)建立供伺服器使用的 API 金鑰。將 API 限制為 YouTube Data API v3，檢查配額與用量提醒。[Google 建議限制金鑰的用法](https://cloud.google.com/docs/authentication/api-keys-best-practices)。
2. 在 [Vercel 正式專案的環境變數](https://vercel.com/yy-7419/lumilive-concert/settings/environment-variables)新增 `YOUTUBE_DATA_API_KEY`，選 Production 並設為敏感值。金鑰只填在 Vercel，不要傳到聊天室、放在網址、提交進專案或加上 `VITE_` 前綴。重新部署後才能啟用。
3. 在正式網站點左下歌名，選「其他 → 加歌」，從「內建場次」選一部影片。展開「用時間軸加歌」，點「從 YouTube 尋找分段」。請核對來源和各行起始時間後再加入歌單。
4. `/api/setlist` 只接受十部已指定的影片。先查 [videos.list](https://developers.google.com/youtube/v3/docs/videos/list) 的公開說明，找不到分段再查 [commentThreads.list](https://developers.google.com/youtube/v3/docs/commentThreads/list) 至多 100 則相關性較高的公開頂層留言。優先採用包含至少兩段時間的說明，否則提供最多段的一則留言及其原文連結。伺服器只回傳片號、分段與來源，快取約 10 分鐘。功能不會發言、不會索取使用者的 Google 權杖，也無法存取歷史直播聊天室。
5. 要停用時，先在 Google Cloud 停用該金鑰，再在 Vercel 取消變數並重新部署。這不影響使用者自行貼上的時間軸。
