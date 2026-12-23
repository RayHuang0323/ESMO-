# ESMO 公開靜態發布

本入口只處理桌機公開靜態版。遊戲使用 `career.v32p` 與本機存檔。發布工作不執行 Vite、npm 或任何私有資產載入。核准的 GitHub Release 只能附上 `ESMO-public-dist.zip`，標籤必須指向當時受審查的公開 main。GitHub 附帶的來源封裝也將來自該公開提交。

## 啟用順序

1. Owner 審查本地橋接提交、公開封裝與前置證據。核對現行遠端 main、候選及 26 張原始 Gate 收據。舊 workflow ID `307104926` 必須先於 GitHub Actions 永久停用，再確認所有非終態均為 0。歷史重跑會保留原提交與 ref，所以保留停用狀態。刪除 YAML 會讓該 ID 變成 deleted，實測仍可重跑，完整 SHA 政策則會攔截舊版浮動 action。正式庫保留完整 SHA 政策，原路徑只放無部署權限且無自動觸發的占位檔，確認 ID 不變後將它明確停用；部署前後均驗證停用及占位檔雜湊。
2. 保持原 Pages 網址與 GitHub Actions 發布來源。保留 `github-pages` 環境僅允許 main 分支，加入 Owner 授權的審核者並禁止管理員略過。先在公開 PR 實跑 validate-public-release，確認成功後才啟用 main 的 PR ruleset。必要核准人數為 0，CI 必須成功，禁止 force push、刪除及任何 bypass。Pages 由 Owner 透過環境審核核准，允許啟動者本人審核。任何遠端設定都在核准啟用後執行。
3. 正式原始碼同步使用經審閱的公開 tree。第一個橋接提交只以既有公開 main 為父，tree 是獨立公開根加部署控制檔。可先以經審查的橋接 tree 經 PR 同步。採 squash 時，需檢查實際新 main 的父提交與 tree，並將 release tag 綁定到實際 main SHA；獨立公開來源 SHA 不受橋接方式影響。保護現有 private worktrees；公開 push 只指定接受的公開 ref。
4. 在核准後上傳已驗證 ZIP 到檔案指定的 Release tag。先重核校驗與時效，再於 Actions 從 main 手動啟動全新 run。環境審核前收集驗證結果，審核後再次查 main、舊 workflow、分支規則、收據期限及 Actions artifact 的 ID、run、commit 和服務端 SHA-256。
5. 部署後使用公開 manifest 逐檔比對正式站並執行 Production Smoke。記錄 Pages 部署來源 SHA、Actions ID、傳輸 artifact digest、ZIP digest、原公開來源 SHA。核對失敗保留紀錄並停住，下一步由 Owner 決定。

## 下一版

私人整合基準保留在自己的工作區、分支與封存。僅將經逐檔來源審計且具發布權利的公開來源匯出成新的獨立根，關閉私人模型入口，獨立重建後核對內容及公開封裝。公共 main 每次只接該公開 tree 和審過的發布工具。既有公開 main 歷史沿用原有祖先，私有候選歷史留在本機。三方共同開發基準在部署及 Smoke 後明確記錄，Claude 的 v32p 使用私人正式整合基準的隔離工作區。

公開核准檔含官方 assert 封存雜湊及最少量的收據欄位；原始含本機路徑的收據與 stdout/stderr 在私人證據中。更新核准檔前，以原工具執行當前 SHA 的 Release Gate assert。若只更動此通道，本機與 CI 的通道控制要重跑；遊戲來源或可公開內容變更時，重新取得受影響 Gate 及獨立重建證據。雲端存檔若要開放，另審 Supabase 設定與發布契約。本入口拒絕實際 Supabase URL、publishable/secret key 與 anon/service_role JWT，完全不向封裝注入 repo Variables。
